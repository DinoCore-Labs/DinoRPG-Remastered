import {
	ActionRowBuilder,
	ButtonBuilder,
	type ButtonInteraction,
	ButtonStyle,
	ComponentType,
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	type ModalSubmitInteraction,
	PermissionFlagsBits as P,
	TextInputBuilder,
	TextInputStyle
} from 'discord.js';

import { prisma } from '../database/prisma.js';
import { issueToken, repository, request } from '../github/app.js';
import { canPublish } from './publish.js';

export const linkPrefix = 'dinorpg:link:';
type Interaction = ButtonInteraction | ModalSubmitInteraction;
function permitted(i: Interaction, role: string | null, assigned: string | null) {
	const roles = i.member?.roles;
	return (
		i.memberPermissions?.has(P.Administrator) ||
		!!(
			role &&
			role !== i.guildId &&
			roles &&
			(Array.isArray(roles) ? roles.includes(role) : roles.cache.has(role)) &&
			(!assigned || assigned === i.user.id)
		)
	);
}
export async function linkIssue(i: Interaction) {
	const id = Number(i.customId.slice(linkPrefix.length));
	const fail = (content: string) =>
		i.deferred ? i.editReply(content) : i.reply({ content, flags: MessageFlags.Ephemeral });
	if (!i.guildId || !i.channelId || !Number.isInteger(id) || id < 1 || id > 2147483647) return fail('Ticket invalide.');
	if (i.isModalSubmit()) await i.deferReply({ flags: MessageFlags.Ephemeral });
	const where = { id, guildId: i.guildId, channelId: i.channelId };
	const ticket = await prisma.ticket.findFirst({ where, include: { category: true, githubIssue: true } });
	if (!ticket || !canPublish(ticket) || !permitted(i, ticket.category.staffRoleId, ticket.assignedToId))
		return fail('Association non autorisée.');
	const base = 'https://github.com/' + repository + '/issues/';
	if (ticket.githubIssue) return fail('Issue déjà associée · ' + base + ticket.githubIssue.issueNumber);
	const pending = ticket.githubPendingAt;
	if (pending && Date.now() - pending.getTime() < 300000)
		return fail('Publication en cours. Attends cinq minutes avant de vérifier la liaison.');
	if (i.isButton()) {
		const input = new TextInputBuilder()
			.setCustomId('number')
			.setStyle(TextInputStyle.Short)
			.setPlaceholder('Exemple : 287')
			.setMaxLength(11);
		const label = new LabelBuilder().setLabel('Numéro de l’issue GitHub').setTextInputComponent(input);
		if (pending && i.memberPermissions?.has(P.Administrator))
			label.setDescription('Si aucune issue n’existe après vérification sur GitHub, saisis RESET pour débloquer.');
		return i.showModal(
			new ModalBuilder()
				.setCustomId(i.customId)
				.setTitle('Associer le ticket #' + id)
				.addLabelComponents(label)
		);
	}
	const raw = i.fields.getTextInputValue('number').trim();
	const reset = raw === 'RESET' && pending !== null && i.memberPermissions?.has(P.Administrator);
	const number = Number(raw.replace(/^#/, ''));
	let preview =
		'Débloquer le ticket #' +
		id +
		' ? Confirme avoir vérifié sur GitHub qu’aucune issue n’a été créée. Aucun nouvel envoi automatique.';
	if (!reset) {
		if (!/^#?[1-9]\d{0,9}$/.test(raw) || number > 2147483647) return fail('Numéro invalide.');
		const issue = await issueToken()
			.then(token => request('/repos/' + repository + '/issues/' + number, token))
			.catch(() => null);
		if (!issue || issue.number !== number || issue.pull_request || issue.html_url !== base + number)
			return fail('Issue introuvable, inaccessible ou pull request.');
		preview =
			'Associer le ticket #' +
			id +
			' à cette issue (' +
			issue.state +
			') ?\n' +
			base +
			number +
			'\n' +
			String(issue.title).slice(0, 250);
	}
	const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId('link:yes')
			.setLabel(reset ? 'Débloquer' : 'Associer')
			.setStyle(reset ? ButtonStyle.Danger : ButtonStyle.Primary),
		new ButtonBuilder().setCustomId('link:no').setLabel('Annuler').setStyle(ButtonStyle.Secondary)
	);
	const prompt = await i.editReply({ content: preview, components: [row], allowedMentions: { parse: [] } });
	const answer = await prompt
		.awaitMessageComponent({ componentType: ComponentType.Button, time: 60000, filter: b => b.user.id === i.user.id })
		.catch(() => null);
	if (answer) await answer.deferUpdate();
	const done = (content: string) => i.editReply({ content, components: [] });
	const role = ticket.category.staffRoleId;
	if (
		answer?.customId !== 'link:yes' ||
		!permitted(answer, role, ticket.assignedToId) ||
		(reset && !answer.memberPermissions?.has(P.Administrator))
	)
		return done('Opération annulée.');
	const guard = {
		...where,
		updatedAt: ticket.updatedAt,
		status: ticket.status,
		assignedToId: ticket.assignedToId,
		category: { staffRoleId: role },
		githubPendingAt: pending,
		githubIssue: null,
		publicAtCreation: true,
		type: ticket.type
	};
	const actorId = i.user.id;
	if (reset) {
		const result = await prisma.ticket.updateMany({ where: guard, data: { githubPendingAt: null } });
		return done(result.count ? 'Ticket débloqué. Aucune issue créée.' : 'Ticket modifié. Vérifie son état.');
	}
	const linked = await prisma.ticket
		.update({
			where: guard,
			data: {
				githubPendingAt: null,
				...(process.env.GITHUB_SYNC_ENABLED === 'true' ? { syncJobs: { create: { issueNumber: number } } } : {}),
				githubIssue: { create: { repository, issueNumber: number, linkedById: actorId } },
				history: { create: { actorId, action: 'GITHUB_LINKED' } }
			}
		})
		.catch((error: unknown) => {
			if (['P2002', 'P2025'].includes((error as { code: string }).code)) return null;
			throw error;
		});
	if (!linked) return done('Ticket modifié ou déjà associé. Vérifie son état.');
	const content = 'Ticket #' + id + ' associé à ' + base + number;
	try {
		if (!i.channel?.isSendable()) throw new Error();
		await i.channel.send({ content, allowedMentions: { parse: [] } });
	} catch {
		return done(content + ' · Annonce Discord impossible.');
	}
	return done(content);
}
