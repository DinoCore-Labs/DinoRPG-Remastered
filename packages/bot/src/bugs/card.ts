import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, escapeMarkdown } from 'discord.js';
import type { TicketPriority, TicketStatus } from '../generated/prisma/client.js';
import { repository } from '../github/app.js';
import { shared } from '../i18n/index.js';

export const colors = {
	bugOpen: 0xd83c3e,
	bugWorking: 0xf28b28,
	bugWaiting: 0xf1c40f,
	bugFixed: 0x3498db,
	bugLive: 0x27ae60,
	bugReopened: 0x9b59b6,
	bugDuplicate: 0x95a5a6,
	bugDeclined: 0x555555,
	bugClosed: 0x777777
};
export type Stage = keyof typeof colors;
export const url = (n: number) => 'https://github.com/' + repository + '/issues/' + n;
export type Link = {
	issueNumber: number;
	issueState: string | null;
	closeReason: string | null;
	revision: number;
	issueTitle: string | null;
	issueCreatedAt: Date | null;
	issueUpdatedAt: Date | null;
	ticket: { status: TicketStatus; priority: TicketPriority };
	notices: { revision: number; version: string | null; availableAt: Date; sentAt: Date | null }[];
};
export function summarize(links: Link[]) {
	const first = links[0];
	const closed = first.issueState === 'closed';
	const deployment =
		closed && first.closeReason === 'completed'
			? links
					.flatMap(l =>
						l.notices.filter(n => n.revision === l.revision && n.version && l.issueState === 'closed')
					)
					.sort((a, b) => a.availableAt.getTime() - b.availableAt.getTime())[0]
			: undefined;
	const has = (status: TicketStatus) => links.some(l => l.ticket.status === status);
	let stage: Stage = 'bugOpen';
	if (closed) {
		if (deployment) stage = 'bugLive';
		else if (first.closeReason === 'completed') stage = 'bugFixed';
		else if (first.closeReason === 'duplicate') stage = 'bugDuplicate';
		else if (first.closeReason === 'not_planned') stage = 'bugDeclined';
		else stage = 'bugClosed';
	} else if (has('IN_PROGRESS')) stage = 'bugWorking';
	else if (has('WAITING_USER')) stage = 'bugWaiting';
	else if (links.some(l => l.revision > 0)) stage = 'bugReopened';
	const priority =
		(['urgent', 'high', 'normal', 'low'] as const).find(p =>
			links.some(l => l.ticket.priority.toLowerCase() === p)
		) ?? 'normal';
	return {
		stage,
		priority,
		version: deployment?.version,
		deployedAt: deployment?.sentAt ?? deployment?.availableAt ?? null
	};
}
export function archiveDue(date: Date | null, days: number, now = Date.now()) {
	return !!date && date.getTime() + days * 86400000 <= now;
}
export function render(first: Link, info: ReturnType<typeof summarize>, count: number, id: number) {
	const n = first.issueNumber;
	const title = escapeMarkdown((first.issueTitle ?? '').replace(/^\[bug\]\s*/i, '').replace(/[<>@\r\n]/g, ' ')).slice(
		0,
		210
	);
	const embed = new EmbedBuilder()
		.setTitle('🐛 #' + n + ' · ' + title)
		.setURL(url(n))
		.setColor(colors[info.stage])
		.setDescription('**' + shared[info.stage] + '**' + (info.version ? ' · ' + info.version : ''))
		.addFields(
			{ name: shared.priorityChange, value: shared[info.priority], inline: true },
			{ name: shared.bugCount, value: String(count), inline: true }
		)
		.setFooter({ text: 'DinoRPG Remastered · ' + shared.bugsBoard });
	if (first.issueCreatedAt)
		embed.addFields({
			name: shared.bugDate,
			value: '<t:' + Math.floor(first.issueCreatedAt.getTime() / 1000) + ':d>',
			inline: true
		});
	if (first.issueUpdatedAt) embed.setTimestamp(first.issueUpdatedAt);
	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('GitHub').setURL(url(n)),
		new ButtonBuilder()
			.setStyle(ButtonStyle.Primary)
			.setCustomId('bugs:follow:' + id)
			.setLabel(shared.bugFollow),
		new ButtonBuilder()
			.setStyle(ButtonStyle.Secondary)
			.setCustomId('bugs:affected:' + id)
			.setLabel(shared.bugMe)
	);
	return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}
