import { writeSync } from 'node:fs';

const levels = { debug: 10, info: 20, warn: 30, error: 40 };
type Level = keyof typeof levels;
const events = {
	'rules.transition_failed': 'error',
	'rules.reminder_failed': 'warn',
	'bot.ready': 'info',
	'bot.commands': 'info',
	'bot.stopping': 'info',
	'bot.stopped': 'info',
	'bot.shutdown_failed': 'error',
	'bot.start_failed': 'error',
	'bot.exception': 'error',
	'bot.rejection': 'error',
	'db.ready': 'info',
	'discord.error': 'error',
	'discord.shard_error': 'error',
	'discord.interaction_failed': 'error',
	'discord.reply_failed': 'warn',
	'discord.welcome_failed': 'warn',
	'discord.welcome_missing': 'warn',
	'xp.role_unconfigured': 'warn',
	'xp.role_missing': 'warn',
	'xp.role_failed': 'warn',
	'xp.member_failed': 'warn',
	'xp.processing_failed': 'error',
	'ticket.reply_tracking_failed': 'warn',
	'ticket.followup_failed': 'warn',
	'ticket.followup_disabled': 'warn',
	'ticket.followup_sent': 'info',
	'ticket.auto_closed': 'info',
	'ticket.duplicates_failed': 'warn',
	'ticket.channel_ready': 'info',
	'ticket.channel_failed': 'error',
	'ticket.cleanup_failed': 'error',
	'ticket.panel_cleanup_failed': 'error',
	'ticket.summary_failed': 'error',
	'ticket.transition_failed': 'error',
	'ticket.controls_failed': 'warn',
	'ticket.updated': 'debug',
	'github.auth_failed': 'error',
	'github.labels_failed': 'error',
	'github.publish_failed': 'error',
	'github.link_failed': 'error',
	'github.lookup_failed': 'warn',
	'github.announcement_failed': 'warn',
	'github.published': 'info',
	'github.linked': 'info',
	'github.webhook_ready': 'info',
	'github.webhook_rejected': 'debug',
	'github.webhook_accepted': 'debug',
	'github.enqueue_failed': 'error',
	'github.queue_failed': 'error',
	'suggestions.refresh_failed': 'warn',
	'suggestions.dm_failed': 'warn',
	'bugs.refresh_failed': 'warn',
	'bugs.dm_failed': 'warn',
	'github.sync_retry': 'warn',
	'github.sync_done': 'debug',
	'github.refresh_failed': 'warn',
	'github.notice_sent': 'debug',
	'github.notice_retry': 'warn'
} as const satisfies Record<string, Level>;

const fields = ['ticketId', 'issueNumber', 'jobId', 'noticeId', 'attempt', 'xpLevel', 'status'] as const;
type Context = Partial<Record<(typeof fields)[number], number>>;
type EventName = keyof typeof events;
const networkCodes = new Set([
	'ECONNREFUSED',
	'ECONNRESET',
	'EADDRINUSE',
	'ENOTFOUND',
	'ETIMEDOUT',
	'EAI_AGAIN',
	'ENOENT',
	'EACCES',
	'UND_ERR_CONNECT_TIMEOUT'
]);
function threshold() {
	const level = process.env.BOT_LOG_LEVEL;
	return level === 'debug' || level === 'warn' || level === 'error' ? levels[level] : levels.info;
}

// Never serialize objects from Discord, Prisma or GitHub, even at debug level.
function line(event: EventName, context: Context, error: unknown) {
	if (!Object.hasOwn(events, event)) return;
	const level = events[event];
	if (levels[level] < threshold()) return;
	const data: Context & { code?: number | string } = {};
	for (const key of fields) {
		const n = context[key];
		if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 2147483647) data[key] = n;
	}
	try {
		const { code, status } = (error ?? {}) as { code?: unknown; status?: unknown };
		if (typeof code === 'number' && Number.isInteger(code) && code > 0 && code <= 999999) data.code = code;
		if (typeof code === 'string' && (networkCodes.has(code) || /^P[0-9]{4}$/.test(code))) data.code = code;
		if (typeof status === 'number' && Number.isInteger(status) && status >= 100 && status < 600) data.status = status;
	} catch {
		/* Some library errors expose throwing getters. */
	}
	return JSON.stringify({ time: new Date().toISOString(), service: 'dinorpg-bot', level, event, ...data });
}
export function log(event: EventName, context: Context = {}, error?: unknown) {
	const text = line(event, context, error);
	if (!text) return;
	if (events[event] === 'error' || events[event] === 'warn') console.error(text);
	else console.log(text);
}

// Flush the final record even when stdout/stderr are pipes managed by systemd.
export function fatal(event: 'bot.exception' | 'bot.rejection' | 'bot.start_failed', error: unknown): never {
	try {
		writeSync(2, line(event, {}, error) + '\n');
	} finally {
		process.exit(1);
	}
}
