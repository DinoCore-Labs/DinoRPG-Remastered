import type { JobDefinition } from '../../../prisma/index.js';
import { logSchedulerError, logSchedulerSuccess } from '../logger/Helpers/logScheduler.js';
import { prisma } from '../prisma.js';
import {
	TOURNAMENT_FINALS_R0_JOB_KEY,
	TOURNAMENT_FINALS_R1_JOB_KEY,
	TOURNAMENT_FINALS_R2_JOB_KEY,
	TOURNAMENT_FINALS_R3_JOB_KEY,
	TOURNAMENT_FINALS_R4_JOB_KEY,
	TOURNAMENT_INIT_JOB_KEY,
	TOURNAMENT_POOLS_R1_JOB_KEY,
	TOURNAMENT_POOLS_R2_JOB_KEY,
	TOURNAMENT_POOLS_START_JOB_KEY
} from '../utils/tournamentManager.js';
import { nextDailyAtUtc, nextWeeklyAtUtc } from './helpers/time.js';

const WEEKLY_JOB_DAYS: Record<string, number> = {
	[TOURNAMENT_INIT_JOB_KEY]: 1,
	[TOURNAMENT_POOLS_START_JOB_KEY]: 1,
	[TOURNAMENT_POOLS_R1_JOB_KEY]: 1,
	[TOURNAMENT_POOLS_R2_JOB_KEY]: 2,
	[TOURNAMENT_FINALS_R0_JOB_KEY]: 3,
	[TOURNAMENT_FINALS_R1_JOB_KEY]: 4,
	[TOURNAMENT_FINALS_R2_JOB_KEY]: 5,
	[TOURNAMENT_FINALS_R3_JOB_KEY]: 6,
	[TOURNAMENT_FINALS_R4_JOB_KEY]: 0
};

const INSTANCE_ID = process.env.INSTANCE_ID ?? `local-${process.pid}`;

export type JobHandlerResult = void | { nextRunAt?: Date | null; disable?: boolean };
export type JobHandler = () => Promise<JobHandlerResult>;

function resolveNextRun(
	job: {
		key: string;
		type: 'DAILY_AT' | 'INTERVAL';
		dailyHour: number | null;
		dailyMinute: number | null;
		intervalMs: number | null;
	},
	result: JobHandlerResult
) {
	if (result && typeof result === 'object' && 'nextRunAt' in result) {
		return result.nextRunAt ?? null;
	}
	return computeNextRun(job);
}

function computeNextRun(job: {
	key: string;
	type: 'DAILY_AT' | 'INTERVAL';
	dailyHour: number | null;
	dailyMinute: number | null;
	intervalMs: number | null;
}) {
	if (job.type === 'DAILY_AT') {
		const weeklyDay = WEEKLY_JOB_DAYS[job.key];
		if (weeklyDay !== undefined) {
			return nextWeeklyAtUtc(weeklyDay, job.dailyHour ?? 0, job.dailyMinute ?? 0);
		}
		return nextDailyAtUtc(job.dailyHour ?? 0, job.dailyMinute ?? 0);
	}
	if (job.type === 'INTERVAL') {
		const ms = job.intervalMs ?? 60_000;
		return new Date(Date.now() + ms);
	}
	return null;
}

type SchedulerLog = { info: Function; error: Function };

// Une panne de journalisation ne doit ni modifier le résultat du job ni rejeter le tick.
function report(write: () => unknown) {
	const fallback = (err: unknown) => {
		try {
			console.error('[scheduler] Logging failed', err);
		} catch {
			// Aucune autre sortie disponible.
		}
	};
	try {
		void Promise.resolve(write()).catch(fallback);
	} catch (err) {
		fallback(err);
	}
}

async function claimJob(job: JobDefinition) {
	const lockedAt = new Date();
	const expiredBefore = new Date(lockedAt.getTime() - job.lockTimeoutS * 1000);
	return prisma.$transaction(async tx => {
		const updated = await tx.jobDefinition.updateMany({
			where: {
				id: job.id,
				enabled: true,
				nextRunAt: job.nextRunAt,
				OR: [{ lockedAt: null }, { lockedAt: { lt: expiredBefore } }]
			},
			data: { lockedAt, lockedBy: INSTANCE_ID, status: 'RUNNING' }
		});
		if (updated.count !== 1) return null;
		const run = await tx.jobRun.create({ data: { jobId: job.id, triggeredBy: 'scheduler' } });
		return { id: run.id, lockedAt };
	});
}

async function runJob(job: JobDefinition, handler: JobHandler, log: SchedulerLog) {
	const run = await claimJob(job);
	if (!run) return;
	const startedAt = Date.now();
	const context = { jobKey: job.key, jobId: job.id, jobRunId: run.id, instanceId: INSTANCE_ID };
	report(() => log.info({ category: 'jobs', action: 'job_started', ...context }, 'Job started'));

	let nextRunAt: Date | null;
	let disable = false;
	let failure: string | null = null;
	try {
		const result = await handler();
		disable = result?.disable === true;
		nextRunAt = disable ? null : resolveNextRun(job, result);
	} catch (err) {
		report(() =>
			log.error(
				{ category: 'jobs', action: 'job_failed', ...context, durationMs: Date.now() - startedAt, err },
				'Job failed'
			)
		);
		report(() => logSchedulerError('jobs.scheduler', err, { ...context, status: 'FAILED' }));
		failure = err instanceof Error ? err.message : String(err);
		nextRunAt = computeNextRun(job);
	}

	// Ne pas relancer le handler si seule la persistance du résultat échoue.
	const endedAt = new Date();
	await prisma.$transaction(async tx => {
		// Un autre serveur peut avoir repris le verrou après son expiration.
		await tx.jobDefinition.updateMany({
			where: { id: job.id, lockedBy: INSTANCE_ID, lockedAt: run.lockedAt },
			data: {
				status: failure === null ? 'SUCCESS' : 'FAILED',
				lastRunAt: endedAt,
				nextRunAt,
				...(disable ? { enabled: false } : {}),
				lastError: failure,
				lockedAt: null,
				lockedBy: null
			}
		});
		await tx.jobRun.update({
			where: { id: run.id },
			data: { endedAt, success: failure === null, error: failure }
		});
	});
	if (failure !== null) return;
	report(() => logSchedulerSuccess('jobs.scheduler', { ...context, status: 'SUCCESS', nextRunAt }));
	report(() =>
		log.info(
			{
				category: 'jobs',
				action: 'job_completed',
				...context,
				durationMs: Date.now() - startedAt,
				nextRunAt
			},
			'Job completed'
		)
	);
}

export function startScheduler(handlers: Record<string, JobHandler>, log: SchedulerLog, tickMs = 10_000) {
	const running = new Set<string>();
	let stopped = false;
	async function tick() {
		const dueJobs = await prisma.jobDefinition.findMany({
			where: { enabled: true, nextRunAt: { lte: new Date() } },
			orderBy: { nextRunAt: 'asc' },
			take: 20
		});
		for (const job of dueJobs) {
			if (stopped) break;
			const handler = handlers[job.key];
			if (!handler || running.has(job.id)) continue;
			running.add(job.id);
			try {
				await runJob(job, handler, log);
			} catch (err) {
				report(() =>
					log.error(
						{
							category: 'jobs',
							action: 'scheduler_job_error',
							jobKey: job.key,
							jobId: job.id,
							instanceId: INSTANCE_ID,
							err
						},
						'Scheduler could not process job'
					)
				);
			} finally {
				running.delete(job.id);
			}
		}
	}

	const timer = setInterval(() => {
		void tick().catch(err => {
			report(() =>
				log.error(
					{ category: 'jobs', action: 'scheduler_tick_failed', instanceId: INSTANCE_ID, err },
					'Scheduler tick failed'
				)
			);
		});
	}, tickMs);
	report(() =>
		log.info(
			{
				category: 'jobs',
				action: 'scheduler_started',
				tickMs,
				instanceId: INSTANCE_ID,
				handlerCount: Object.keys(handlers).length
			},
			'Scheduler started'
		)
	);
	return () => {
		stopped = true;
		clearInterval(timer);
	};
}
