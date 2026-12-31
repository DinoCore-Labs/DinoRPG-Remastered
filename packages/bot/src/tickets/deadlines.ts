import type { Ticket, TicketStatus, TicketType } from '../generated/prisma/client.js';

const hour = 3600000;
const types: TicketType[] = ['BUG', 'SUGGESTION', 'TRANSLATION', 'OTHER', 'REPORT', 'ACCOUNT', 'SECURITY'];
export function policy(env: NodeJS.ProcessEnv = process.env) {
	const hours = (name: string, fallback: number) => {
		const value = Number(env[name] ?? fallback);
		if (!Number.isInteger(value) || value < 1 || value > 8760) throw new Error('Invalid ' + name);
		return value * hour;
	};
	const first = hours('TICKET_REMINDER_HOURS', 48);
	const warning = hours('TICKET_WARNING_HOURS', 120);
	const close = hours('TICKET_CLOSE_HOURS', 168);
	const archive = hours('TICKET_ARCHIVE_HOURS', 72);
	if (!(first < warning && warning < close)) throw new Error('Invalid reminder order');
	const enabled = (env.TICKET_FOLLOWUP_TYPES ?? 'BUG,SUGGESTION,TRANSLATION,OTHER')
		.split(',')
		.map(s => s.trim().toUpperCase())
		.filter(Boolean);
	if (enabled.some(t => !types.includes(t as TicketType))) throw new Error('Invalid ticket category');
	return { first, warning, close, archive, types: types.filter(t => enabled.includes(t)) };
}
export type Policy = ReturnType<typeof policy>;
export function timers(from: TicketStatus, to: TicketStatus) {
	if (from === to) return {};
	return {
		followUpSince: to === 'WAITING_USER' || to === 'RESOLVED' ? new Date() : null,
		remindedAt: null,
		warnedAt: null
	};
}
export type Tracked = Pick<
	Ticket,
	'status' | 'type' | 'followUpSince' | 'remindedAt' | 'warnedAt' | 'githubPendingAt'
> & {
	githubIssue: {
		issueState: string | null;
		revision: number;
		closeReason: string | null;
		notices: { kind: string; revision: number; sentAt: Date | null }[];
	} | null;
};
export function due(ticket: Tracked, config: Policy, now: number) {
	if (!config.types.includes(ticket.type) || !ticket.followUpSince || ticket.githubPendingAt) return;
	const start = ticket.followUpSince.getTime();
	if (ticket.status === 'RESOLVED') {
		const link = ticket.githubIssue;
		let since = start;
		if (link) {
			if (link.issueState !== 'closed') return;
			const kind = link.closeReason === 'completed' ? 'DEPLOYED' : 'CLOSED';
			const notice = link.notices.find(n => n.revision === link.revision && n.kind === kind);
			if (!notice?.sentAt) return;
			since = Math.max(start, notice.sentAt.getTime());
		}
		if (now >= since + config.archive) return 'archive';
	}
	if (ticket.status !== 'WAITING_USER') return;
	if (!ticket.remindedAt) return now >= start + config.first ? 'remind' : undefined;
	// Preserve response windows even after an outage or failed delivery.
	if (!ticket.warnedAt) return now >= ticket.remindedAt.getTime() + config.warning - config.first ? 'warn' : undefined;
	if (now >= ticket.warnedAt.getTime() + config.close - config.warning) return 'close';
}
