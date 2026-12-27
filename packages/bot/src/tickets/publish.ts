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
import { isPublicType } from './panel.js';

type Candidate = Pick<Ticket, 'status'> & Partial<Pick<Ticket, 'type' | 'publicAtCreation'>>;
export function canPublish(t: Candidate) {
	return !!t.publicAtCreation && !!t.type && isPublicType(t.type) && t.status !== 'CLOSED' && t.status !== 'RESOLVED';
}
const url = (n: number) => 'https://github.com/' + repository + '/issues/' + n;
const uncertain =
	'Publication à vérifier sur GitHub. Utilise « Associer une issue » avec son numéro. Nouvel envoi bloqué.';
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
	if (!canPublish(t)) return i.editReply('Ce ticket ne peut pas être publié.');
	const ticketId = t.id;
	const existing = await prisma.ticketGithubIssue.findUnique({ where: { ticketId } });
	if (existing) return i.editReply('Issue déjà associée · ' + url(existing.issueNumber));
	if (t.githubPendingAt) return i.editReply(uncertain);
	const details = issueDetails(t);
	const labels = labelsFor(t.type, t.priority);
	const prompt = await i.editReply({
		content:
			'Publication publique sur ' +
			repository +
			'. Vérifie que le texte ne contient aucune donnée personnelle. Libellés prévus (créés si absents) · ' +
			labels.join(', '),
		embeds: [
			new EmbedBuilder().setTitle(details.title).setDescription('\x60\x60\x60\n' + details.body + '\n\x60\x60\x60')
		],
		components: [
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder().setCustomId('issue:yes').setLabel('Publier sur GitHub').setStyle(ButtonStyle.Danger),
				new ButtonBuilder().setCustomId('issue:no').setLabel('Annuler').setStyle(ButtonStyle.Secondary)
			)
		],
		allowedMentions: { parse: [] }
	});
	const answer = await prompt
		.awaitMessageComponent({ componentType: ComponentType.Button, time: 60000, filter: b => b.user.id === i.user.id })
		.catch(() => null);
	if (answer) await answer.deferUpdate();
	const done = (content: string) => i.editReply({ content, embeds: [], components: [] });
	if (answer?.customId !== 'issue:yes') return done('Publication annulée.');
	const roles = answer.member?.roles;
	const actorId = i.user.id;
	const authorized =
		role && role !== i.guildId && roles && (Array.isArray(roles) ? roles.includes(role) : roles.cache.has(role));
	if (
		!answer.memberPermissions?.has(PermissionFlagsBits.Administrator) &&
		!(authorized && (!t.assignedToId || t.assignedToId === actorId))
	)
		return done('Autorisation expirée.');
	await done('Publication en cours…');
	const token = await issueToken().catch(() => null);
	if (!token) return done('Authentification impossible. Vérifie github:check.');
	const githubPendingAt = new Date();
	const claim = await prisma.ticket.updateMany({
		where: {
			id: ticketId,
			guildId: t.guildId,
			channelId: t.channelId,
			updatedAt: t.updatedAt,
			type: t.type,
			publicAtCreation: true,
			status: t.status,
			assignedToId: t.assignedToId,
			category: { staffRoleId: role },
			githubPendingAt: null,
			githubIssue: null
		},
		data: { githubPendingAt }
	});
	if (!claim.count) return done('Ticket modifié ou publication déjà demandée. Aucun nouvel envoi.');
	let prepared: string[];
	try {
		prepared = await prepareLabels(token, labels);
	} catch {
		await prisma.ticket.updateMany({ where: { id: ticketId, githubPendingAt }, data: { githubPendingAt: null } });
		return done('Échec de préparation des labels. Aucune issue créée.');
	}
	let issueNumber: number;
	try {
		issueNumber = await createIssue(token, { ...details, labels: prepared });
	} catch (error) {
		if (error instanceof GitHubError && [400, 401, 403, 404, 422, 429].includes(error.status)) {
			await prisma.ticket.updateMany({ where: { id: ticketId, githubPendingAt }, data: { githubPendingAt: null } });
			return done('Publication refusée par GitHub (HTTP ' + error.status + ').');
		}
		return done(uncertain);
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
	} catch {
		return done('Issue créée, liaison à vérifier en base · ' + link);
	}
	try {
		if (!i.message.channel.isSendable()) throw new Error('Canal indisponible');
		await i.message.channel.send({
			content: 'Ticket #' + ticketId + ' · Issue GitHub #' + issueNumber + '\n' + link,
			allowedMentions: { parse: [] }
		});
	} catch {
		return done('Issue liée, annonce Discord impossible · ' + link);
	}
	return done('Issue créée · ' + link);
}
