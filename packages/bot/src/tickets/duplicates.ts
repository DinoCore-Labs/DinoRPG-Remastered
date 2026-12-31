import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	ComponentType,
	type Guild,
	type ModalSubmitInteraction,
	PermissionFlagsBits as P
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import { messages } from '../i18n/index.js';
import { log } from '../log.js';

type Kind = 'BUG' | 'SUGGESTION';
const common = new Set(
	(
		'bug bugs suggestion suggestions probleme problem problema fehler ' +
		'avec dans pour sur des une les aux que est mon mes pas plus du le la un de en et ' +
		'the and for with from this that when not can cannot are ' +
		'los las del una con por para que como ' +
		'der die das den dem ein eine und mit von auf fur ist nicht'
	).split(' ')
);

function normalize(title: string) {
	return title
		.toLowerCase()
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

function words(text: string) {
	return new Set(text.split(' ').filter(w => !common.has(w) && (w.length >= 3 || /^\d+$/.test(w))));
}

// Rank exact matches first. Require two meaningful words for partial matches.
export function similarity(left: string, right: string) {
	const a = normalize(left),
		b = normalize(right);
	const x = words(a),
		y = words(b);
	if (!x.size || !y.size) return 0;
	if (a === b) return 1;
	const overlap = [...x].filter(w => y.has(w)).length;
	if (overlap < 2) return 0;
	const score = (2 * overlap) / (x.size + y.size);
	return score >= 0.6 ? Math.min(score, 0.99) : 0;
}

async function candidates(guild: Guild, userId: string, type: Kind, title: string, submissionId: string) {
	const tickets = await prisma.ticket.findMany({
		where: {
			guildId: guild.id,
			type,
			publicAtCreation: true,
			channelId: { not: null },
			status: { in: ['OPEN', 'CLAIMED', 'WAITING_USER', 'IN_PROGRESS'] },
			OR: [{ submissionId: null }, { submissionId: { not: submissionId } }]
		},
		orderBy: { id: 'desc' },
		take: 250,
		select: { id: true, title: true, channelId: true }
	});
	const ranked = tickets
		.map(ticket => ({ ...ticket, score: similarity(title, ticket.title) }))
		.filter(t => t.score > 0)
		.sort((a, b) => b.score - a.score || b.id - a.id);
	if (!ranked.length) return [];
	const [member, channels] = await Promise.all([
		guild.members.fetch({ user: userId, force: true }),
		guild.channels.fetch()
	]);
	const read = [P.ViewChannel, P.ReadMessageHistory];
	// A cached public channel can have become private since the last gateway event.
	const visible: typeof ranked = [];
	for (const candidate of ranked) {
		if (!candidate.channelId) continue;
		const channel = channels.get(candidate.channelId);
		if (channel?.type !== ChannelType.GuildText || channel.guildId !== guild.id) continue;
		if (!channel.permissionsFor(guild.roles.everyone)?.has(read) || !channel.permissionsFor(member)?.has(read))
			continue;
		visible.push(candidate);
		if (visible.length === 3) break;
	}
	return visible;
}

export async function reviewDuplicates(i: ModalSubmitInteraction, type: Kind, title: string, submissionId: string) {
	if (!i.guild) return 'none';
	const matches = await candidates(i.guild, i.user.id, type, title, submissionId).catch(error => {
		log('ticket.duplicates_failed', {}, error);
		return [];
	});
	if (!matches.length) return 'none';
	const ui = messages(i.locale);
	const create = 'duplicate:create:' + submissionId,
		cancel = 'duplicate:cancel:' + submissionId;
	const controls = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setCustomId(create).setLabel(ui.createAnyway).setStyle(ButtonStyle.Primary),
		new ButtonBuilder().setCustomId(cancel).setLabel(ui.cancel).setStyle(ButtonStyle.Secondary)
	);
	// The modal was deferred ephemerally. Keep its fields and uploads in this interaction only.
	const prompt = await i.editReply({
		content: [
			ui.similarTickets,
			...matches.map(
				t =>
					'[#' +
					t.id +
					'](https://discord.com/channels/' +
					i.guildId +
					'/' +
					t.channelId +
					') · ' +
					'`' +
					t.title.replace(/[`\r\n]/g, ' ') +
					'`'
			),
			ui.duplicateHint
		].join('\n'),
		components: [controls],
		allowedMentions: { parse: [] }
	});
	const answer = await prompt
		.awaitMessageComponent({
			componentType: ComponentType.Button,
			time: 300000,
			filter: b => b.user.id === i.user.id && (b.customId === create || b.customId === cancel)
		})
		.catch(() => null);
	if (!answer) {
		await i.editReply({ components: [], content: ui.duplicateExpired });
		return 'expired';
	}
	const proceed = answer.customId === create;
	await answer.update({ components: [], content: proceed ? ui.creatingTicket : ui.cancelled });
	return proceed ? 'create' : 'cancel';
}
