import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startScheduler } from '../../src/jobs/scheduler.js';

const db = vi.hoisted(() => ({
	jobDefinition: { findMany: vi.fn(), updateMany: vi.fn() },
	jobRun: { create: vi.fn(), update: vi.fn() }
}));
vi.mock('../../src/prisma.js', () => ({
	prisma: { ...db, $transaction: (work: (tx: typeof db) => Promise<unknown>) => work(db) }
}));
vi.mock('../../src/logger/Helpers/logScheduler.js', () => ({
	logSchedulerSuccess: vi.fn(),
	logSchedulerError: vi.fn()
}));
vi.mock('../../src/utils/tournamentManager.js', () => ({
	TOURNAMENT_FINALS_R0_JOB_KEY: 'TOURNAMENT_FINALS_R0_JOB_KEY',
	TOURNAMENT_FINALS_R1_JOB_KEY: 'TOURNAMENT_FINALS_R1_JOB_KEY',
	TOURNAMENT_FINALS_R2_JOB_KEY: 'TOURNAMENT_FINALS_R2_JOB_KEY',
	TOURNAMENT_FINALS_R3_JOB_KEY: 'TOURNAMENT_FINALS_R3_JOB_KEY',
	TOURNAMENT_FINALS_R4_JOB_KEY: 'TOURNAMENT_FINALS_R4_JOB_KEY',
	TOURNAMENT_INIT_JOB_KEY: 'TOURNAMENT_INIT_JOB_KEY',
	TOURNAMENT_POOLS_R1_JOB_KEY: 'TOURNAMENT_POOLS_R1_JOB_KEY',
	TOURNAMENT_POOLS_R2_JOB_KEY: 'TOURNAMENT_POOLS_R2_JOB_KEY',
	TOURNAMENT_POOLS_START_JOB_KEY: 'TOURNAMENT_POOLS_START_JOB_KEY'
}));

const log = { info: vi.fn(), error: vi.fn() };
const first = vi.fn();
const second = vi.fn();
const job = { id: '1', key: 'first', type: 'INTERVAL', intervalMs: 5000, lockTimeoutS: 300, nextRunAt: new Date(0) };
const tick = () => vi.advanceTimersByTimeAsync(100);
let stop: () => void;

beforeEach(() => {
	vi.useFakeTimers();
	vi.resetAllMocks();
	db.jobDefinition.findMany.mockResolvedValue([job, { ...job, id: '2', key: 'second' }]);
	db.jobDefinition.updateMany.mockResolvedValue({ count: 1 });
	db.jobRun.create.mockResolvedValue({ id: 'run' });
	db.jobRun.update.mockResolvedValue({});
	first.mockResolvedValue(undefined);
	second.mockResolvedValue(undefined);
	stop = startScheduler({ first, second }, log, 100);
});

afterEach(() => {
	stop();
	vi.useRealTimers();
});

describe('scheduler failure isolation', () => {
	it('recovers on the next tick when polling fails', async () => {
		db.jobDefinition.findMany.mockRejectedValueOnce(new Error('offline'));
		await tick();
		expect(log.error).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'scheduler_tick_failed' }),
			expect.any(String)
		);
		expect(first).not.toHaveBeenCalled();
		await tick();
		expect(first).toHaveBeenCalledOnce();
	});

	it.each(['lock', 'create'])('continues the batch after a %s failure', async stage => {
		const call = stage === 'lock' ? db.jobDefinition.updateMany : db.jobRun.create;
		call.mockRejectedValueOnce(new Error(stage));
		await tick();
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledOnce();
		expect(log.error).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'scheduler_job_error', jobId: '1' }),
			expect.any(String)
		);
	});

	it.each([true, false])('contains history write errors after handler success=%s', async success => {
		if (!success) first.mockRejectedValueOnce(new Error('job error'));
		db.jobRun.update.mockRejectedValueOnce(new Error('history unavailable'));
		await tick();
		expect(first).toHaveBeenCalledOnce();
		expect(second).toHaveBeenCalledOnce();
		expect(db.jobRun.update).toHaveBeenCalledTimes(2);
		expect(log.error).toHaveBeenCalledWith(
			expect.objectContaining({ action: 'scheduler_job_error' }),
			expect.any(String)
		);
	});

	it('contains a failure while recording a failed definition', async () => {
		first.mockRejectedValueOnce(new Error('job error'));
		db.jobDefinition.updateMany.mockResolvedValueOnce({ count: 1 }).mockRejectedValueOnce(new Error('database error'));
		await tick();
		expect(second).toHaveBeenCalledOnce();
		expect(log.error).toHaveBeenCalledTimes(2);
	});

	it('does not execute a task already claimed or rescheduled elsewhere', async () => {
		db.jobDefinition.updateMany.mockResolvedValueOnce({ count: 0 });
		await tick();
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledOnce();
		expect(db.jobRun.create).toHaveBeenCalledOnce();
	});

	it('records failures and supports one-shot jobs', async () => {
		first.mockRejectedValueOnce(new Error('broken'));
		second.mockResolvedValueOnce({ disable: true });
		await tick();
		expect(db.jobDefinition.updateMany).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				where: expect.objectContaining({ lockedAt: expect.any(Date), lockedBy: expect.any(String) }),
				data: expect.objectContaining({
					status: 'FAILED',
					lastError: 'broken',
					lockedAt: null,
					lockedBy: null,
					nextRunAt: expect.any(Date)
				})
			})
		);
		expect(db.jobDefinition.updateMany).toHaveBeenNthCalledWith(
			4,
			expect.objectContaining({
				data: expect.objectContaining({ status: 'SUCCESS', enabled: false, nextRunAt: null })
			})
		);
	});

	it('contains logging failures and keeps polling', async () => {
		const fallback = vi.spyOn(console, 'error').mockImplementation(() => {});
		log.error.mockRejectedValueOnce(new Error('logger offline'));
		db.jobDefinition.findMany.mockRejectedValueOnce(new Error('offline'));
		await tick();
		log.info.mockImplementationOnce(() => {
			throw new Error('logger failed');
		});
		await tick();
		expect(fallback).toHaveBeenCalledTimes(2);
		expect(first).toHaveBeenCalledOnce();
	});

	it('skips a running job without blocking another job or restarting after stop', async () => {
		let finish!: () => void;
		first.mockReturnValueOnce(
			new Promise<void>(resolve => {
				finish = resolve;
			})
		);
		await tick();
		await tick();
		expect(first).toHaveBeenCalledOnce();
		expect(second).toHaveBeenCalledOnce();
		stop();
		finish();
		await tick();
		expect(second).toHaveBeenCalledOnce();
		expect(db.jobDefinition.findMany).toHaveBeenCalledTimes(2);
	});
});
