import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, escapeMarkdown } from 'discord.js';

import type { SuggestionCard, SuggestionPhase } from '../generated/prisma/client.js';
import { repository } from '../github/app.js';
import { shared } from '../i18n/index.js';

export const phases = {
	VOTING: 'ideasVoting',
	REVIEW: 'ideasReview',
	ACCEPTED: 'ideasAccepted',
	DEVELOPMENT: 'ideasDev',
	DEFERRED: 'ideasDeferred',
	DECLINED: 'ideasDeclined'
} as const satisfies Record<SuggestionPhase, keyof typeof shared>;
export const colors = {
	ideasVoting: 0x3498db,
	ideasReview: 0xf1c40f,
	ideasAccepted: 0x27ae60,
	ideasDev: 0xe67e22,
	ideasDeferred: 0x95a5a6,
	ideasDeclined: 0xc0392b,
	ideasReady: 0x9b59b6,
	ideasLive: 0x2ecc71,
	bugDuplicate: 0x777777,
	bugClosed: 0x777777
};
export type Stage = keyof typeof colors;
export const url = (issue: number) => 'https://github.com/' + repository + '/issues/' + issue;
export const details = {
	ticketId: true,
	issueNumber: true,
	issueTitle: true,
	issueUpdatedAt: true,
	issueState: true,
	closeReason: true,
	revision: true,
	notices: { where: { kind: 'DEPLOYED' }, select: { revision: true, version: true } }
} as const;
export type Link = {
	ticketId: number;
	issueNumber: number;
	issueTitle: string | null;
	issueUpdatedAt: Date | null;
	issueState: string | null;
	closeReason: string | null;
	revision: number;
	notices: { revision: number; version: string | null }[];
};
export function status(links: Link[], phase: SuggestionPhase): { stage: Stage; version?: string } {
	const first = links[0];
	if (!first || !first.issueState || first.issueState === 'open') return { stage: phases[phase] };
	if (first.closeReason === 'duplicate') return { stage: 'bugDuplicate' };
	if (first.closeReason === 'not_planned') return { stage: 'ideasDeclined' };
	if (first.closeReason !== 'completed') return { stage: 'bugClosed' };
	for (const link of links) {
		if (link.issueState !== 'closed' || link.closeReason !== 'completed') continue;
		const deployed = link.notices.find(n => n.revision === link.revision && n.version);
		if (deployed?.version) return { stage: 'ideasLive', version: deployed.version };
	}
	return { stage: 'ideasReady' };
}
export function tally(yes: number, no: number) {
	return { yes, no, approval: yes + no ? Math.round((100 * yes) / (yes + no)) + ' %' : '—' };
}
export function vote(previous: boolean | null, action: 'yes' | 'no') {
	const choice = action === 'yes';
	return previous === choice ? null : choice;
}
export function render(
	card: Pick<SuggestionCard, 'id' | 'issueNumber' | 'reply'>,
	title: string,
	info: ReturnType<typeof status>,
	votes: ReturnType<typeof tally>,
	local?: { id: number; channelId: string | null; guildId: string }
) {
	const n = card.issueNumber;
	const label = escapeMarkdown(title.replace(/^\[suggestion\]\s*/i, '').replace(/[<>@\r\n]/g, ' ')).slice(0, 210);
	const embed = new EmbedBuilder()
		.setTitle('💡 ' + (n ? '#' + n : 'Ticket #' + local?.id) + ' · ' + label)
		.setURL(
			n ? url(n) : local?.channelId ? 'https://discord.com/channels/' + local.guildId + '/' + local.channelId : null
		)
		.setColor(colors[info.stage])
		.setDescription('**' + shared[info.stage] + '**' + (info.version ? ' · ' + info.version : ''))
		.addFields(
			{ name: '👍 ' + shared.ideasYes, value: String(votes.yes), inline: true },
			{ name: '👎 ' + shared.ideasNo, value: String(votes.no), inline: true },
			{ name: shared.ideasApproval, value: votes.approval, inline: true }
		)
		.setFooter({ text: 'DinoRPG Remastered · ' + shared.ideasBoard });
	if (card.reply) embed.addFields({ name: shared.ideasReply, value: card.reply });
	const button = (
		action: string,
		text: string,
		style:
			ButtonStyle.Primary | ButtonStyle.Secondary | ButtonStyle.Success | ButtonStyle.Danger = ButtonStyle.Secondary
	) =>
		new ButtonBuilder()
			.setCustomId('idea:' + action + ':' + card.id)
			.setLabel(text)
			.setStyle(style);
	const locked = info.stage !== 'ideasVoting';
	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
		button('yes', shared.ideasYes, ButtonStyle.Success).setDisabled(locked),
		button('no', shared.ideasNo, ButtonStyle.Danger).setDisabled(locked),
		button('follow', shared.bugFollow, ButtonStyle.Primary)
	);
	const more = new ActionRowBuilder<ButtonBuilder>().addComponents(
		button('thread', shared.ideasDiscuss),
		button('top', '🏆 ' + shared.ideasTop)
	);
	return { embeds: [embed], components: [row, more], allowedMentions: { parse: [] } };
}
