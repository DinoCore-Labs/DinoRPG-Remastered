import {
	ActionRowBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	ComponentType,
	EmbedBuilder,
	PermissionFlagsBits
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import type { Ticket } from '../generated/prisma/client.js';
import { createIssue, GitHubError, issueToken, repository } from '../github/app.js';
import { labelsFor, prepareLabels } from '../github/labels.js';
import { messages } from '../i18n/index.js';
import { log } from '../log.js';
import { accepted, approved } from '../suggestions/tickets.js';
import { isPublicType } from './panel.js';

type Candidate = Pick<Ticket, 'status'> & Partial<Pick<Ticket, 'type' | 'publicAtCreation'>>;
export function canPublish(t: Candidate) {
	return !!t.publicAtCreation && !!t.type && isPublicType(t.type) && t.status !== 'CLOSED' && t.status !== 'RESOLVED';
}
const url = (n: number) => 'https://github.com/' + repository + '/issues/' + n;

const clean = (value: string) =>
	value
		.replace(/<[@#][!&]?\d+>/g, '[mention]')
		.replaceAll('@', '＠')
		.replaceAll('\x60', 'ˋ');
export function issueDetails(t: Ticket) {
	const kind = t.type === 'BUG' ? 'Bug' : t.type === 'TRANSLATION' ? 'Traduction' : 'Suggestion';
	return {
		title: '[' + kind + '] ' + clean(t.title),
		body: 'Ticket Discord #' + t.id + '\n\n~~~text\n' + clean(t.description).replaceAll('~~~', '～～～') + '\n~~~'
	};
}

export async function publish(i: ButtonInteraction, t: Ticket, role: string | null) {
	const ui = messages(i.locale);
	if (!t.controlsId || t.controlsId !== i.message.id) return i.editReply(ui.stale);
	if (!canPublish(t)) return i.editReply(ui.cannotPublish);
	const ticketId = t.id;
	const existing = await prisma.ticketGithubIssue.findUnique({ where: { ticketId } });
	if (existing) return i.editReply(ui.already + url(existing.issueNumber));
	if (t.githubPendingAt) return i.editReply(ui.uncertain);
	if (t.type === 'SUGGESTION' && !(await approved(ticketId, t.guildId))) return i.editReply(ui.ideasFirst);
	const details = issueDetails(t);
	if (t.controlsId && t.channelId && i.message.id === t.controlsId && i.message.attachments.size) {
		details.body +=
			'\n\n[Captures sur Discord (accès au salon requis)](https://discord.com/channels/' +
			t.guildId +
			'/' +
			t.channelId +
			'/' +
			t.controlsId +
			')';
	}
	const labels = labelsFor(t.type, t.priority);
	const prompt = await i.editReply({
		content: ui.publishTo + repository + ui.review + labels.join(', '),
		embeds: [
			new EmbedBuilder().setTitle(details.title).setDescription('\x60\x60\x60\n' + details.body + '\n\x60\x60\x60')
		],
		components: [
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder().setCustomId('issue:yes').setLabel(ui.publish).setStyle(ButtonStyle.Danger),
				new ButtonBuilder().setCustomId('issue:no').setLabel(ui.cancel).setStyle(ButtonStyle.Secondary)
			)
		],
		allowedMentions: { parse: [] }
	});
	const answer = await prompt
		.awaitMessageComponent({ componentType: ComponentType.Button, time: 60000, filter: b => b.user.id === i.user.id })
		.catch(() => null);
	if (answer) await answer.deferUpdate();
	const done = (content: string) => i.editReply({ content, embeds: [], components: [] });
	if (answer?.customId !== 'issue:yes') return done(ui.cancelPublish);
	const roles = answer.member?.roles;
	const actorId = i.user.id;
	const authorized =
		role && role !== i.guildId && roles && (Array.isArray(roles) ? roles.includes(role) : roles.cache.has(role));
	if (
		!answer.memberPermissions?.has(PermissionFlagsBits.Administrator) &&
		!(authorized && (!t.assignedToId || t.assignedToId === actorId))
	)
		return done(ui.expired);
	await done(ui.publishing);
	const token = await issueToken().catch(error => {
		log('github.auth_failed', { ticketId }, error);
		return null;
	});
	if (!token) return done(ui.auth);
	const githubPendingAt = new Date();
	const claim = await prisma.ticket.updateMany({
		where: {
			id: ticketId,
			guildId: t.guildId,
			channelId: t.channelId,
			controlsId: t.controlsId,
			updatedAt: t.updatedAt,
			type: t.type,
			publicAtCreation: true,
			status: t.status,
			assignedToId: t.assignedToId,
			category: { staffRoleId: role },
			githubPendingAt: null,
			githubIssue: null,
			...(t.type === 'SUGGESTION' ? { suggestionCard: { is: accepted } } : {})
		},
		data: { githubPendingAt }
	});
	if (!claim.count) return done(ui.blocked);
	let prepared: string[];
	try {
		prepared = await prepareLabels(token, labels);
	} catch (error) {
		log('github.labels_failed', { ticketId }, error);
		await prisma.ticket.updateMany({ where: { id: ticketId, githubPendingAt }, data: { githubPendingAt: null } });
		return done(ui.labels);
	}
	let issueNumber: number;
	try {
		issueNumber = await createIssue(token, { ...details, labels: prepared });
	} catch (error) {
		log('github.publish_failed', { ticketId }, error);
		if (error instanceof GitHubError && [400, 401, 403, 404, 422, 429].includes(error.status)) {
			await prisma.ticket.updateMany({ where: { id: ticketId, githubPendingAt }, data: { githubPendingAt: null } });
			return done(ui.refused + error.status + ').');
		}
		return done(ui.uncertain);
	}
	const link = url(issueNumber);
	try {
		await prisma.ticket.update({
			where: { id: ticketId, githubPendingAt },
			data: {
				githubPendingAt: null,
				...(process.env.GITHUB_SYNC_ENABLED === 'true' ? { syncJobs: { create: { issueNumber: issueNumber } } } : {}),
				githubIssue: { create: { repository, issueNumber, linkedById: actorId } },
				history: { create: { action: 'GITHUB_LINKED', actorId } }
			}
		});
	} catch (error) {
		log('github.link_failed', { ticketId, issueNumber }, error);
		return done(ui.checkLink + link);
	}
	try {
		log('github.published', { ticketId, issueNumber });
		if (!i.message.channel.isSendable()) throw new Error('Canal indisponible');
		await i.message.channel.send({
			content: 'Ticket #' + ticketId + ' · Issue GitHub #' + issueNumber + '\n' + link,
			allowedMentions: { parse: [] }
		});
	} catch (error) {
		log('github.announcement_failed', { ticketId, issueNumber }, error);
		return done(ui.noAnnouncement + link);
	}
	return done(ui.createdIssue + link);
}
