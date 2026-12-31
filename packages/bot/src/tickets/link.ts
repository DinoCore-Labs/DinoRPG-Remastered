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
import { messages, shared } from '../i18n/index.js';
import { log } from '../log.js';
import { accepted, approved } from '../suggestions/tickets.js';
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
	const ui = messages(i.locale);
	const [rawId, stamp, ...extra] = i.customId.slice(linkPrefix.length).split(':');
	const id = Number(rawId);
	const fail = (content: string) =>
		i.deferred ? i.editReply(content) : i.reply({ content, flags: MessageFlags.Ephemeral });
	if (
		extra.length ||
		!i.guildId ||
		!i.channelId ||
		!i.message?.id ||
		!Number.isInteger(id) ||
		id < 1 ||
		id > 2147483647
	)
		return fail(ui.invalidTicket);
	if (i.isModalSubmit()) await i.deferReply({ flags: MessageFlags.Ephemeral });
	const where = { id, guildId: i.guildId, channelId: i.channelId, controlsId: i.message.id };
	const ticket = await prisma.ticket.findFirst({ where, include: { category: true, githubIssue: true } });
	if (!ticket || !canPublish(ticket) || !permitted(i, ticket.category.staffRoleId, ticket.assignedToId))
		return fail(ui.forbidden);
	if (i.isModalSubmit() && stamp !== String(ticket.updatedAt.getTime())) return fail(ui.stale);
	const base = 'https://github.com/' + repository + '/issues/';
	if (ticket.githubIssue) return fail(ui.already + base + ticket.githubIssue.issueNumber);
	const pending = ticket.githubPendingAt;
	if (pending && Date.now() - pending.getTime() < 300000) return fail(ui.waitFive);
	if (ticket.type === 'SUGGESTION' && !pending && !(await approved(id, i.guildId))) return fail(ui.ideasFirst);
	if (i.isButton()) {
		const input = new TextInputBuilder()
			.setCustomId('number')
			.setStyle(TextInputStyle.Short)
			.setPlaceholder(ui.issueExample)
			.setMaxLength(11);
		const label = new LabelBuilder().setLabel(ui.issue).setTextInputComponent(input);
		if (pending && i.memberPermissions?.has(P.Administrator)) label.setDescription(ui.unlockHelp);
		return i.showModal(
			new ModalBuilder()
				.setCustomId(i.customId + ':' + ticket.updatedAt.getTime())
				.setTitle(ui.linkTicket + id)
				.addLabelComponents(label)
		);
	}
	const raw = i.fields.getTextInputValue('number').trim();
	const reset = raw === 'RESET' && pending !== null && i.memberPermissions?.has(P.Administrator);
	const number = Number(raw.replace(/^#/, ''));
	let preview = ui.unlockTicket + id + ui.checkReset;
	if (!reset) {
		if (ticket.type === 'SUGGESTION' && pending && !(await approved(id, i.guildId))) return fail(ui.ideasFirst);
		if (!/^#?[1-9]\d{0,9}$/.test(raw) || number > 2147483647) return fail(ui.invalidNumber);
		const issue = await issueToken()
			.then(token => request('/repos/' + repository + '/issues/' + number, token))
			.catch(error => {
				log('github.lookup_failed', { ticketId: id, issueNumber: number }, error);
				return null;
			});
		if (!issue || issue.number !== number || issue.pull_request || issue.html_url !== base + number)
			return fail(ui.noIssue);
		preview =
			ui.linkTicket +
			id +
			ui.toIssue +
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
			.setLabel(reset ? ui.unlock : ui.link)
			.setStyle(reset ? ButtonStyle.Danger : ButtonStyle.Primary),
		new ButtonBuilder().setCustomId('link:no').setLabel(ui.cancel).setStyle(ButtonStyle.Secondary)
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
		return done(ui.cancelled);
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
		return done(result.count ? ui.unlocked : ui.verify);
	}
	const linked = await prisma.ticket
		.update({
			where: { ...guard, ...(ticket.type === 'SUGGESTION' ? { suggestionCard: { is: accepted } } : {}) },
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
	if (!linked) return done(ui.verifyLink);
	log('github.linked', { ticketId: id, issueNumber: number });
	const content = 'Ticket #' + id + ui.linkedTo + base + number;
	try {
		if (!i.channel?.isSendable()) throw new Error();
		await i.channel.send({
			content: 'Ticket #' + id + shared.linkedTo + base + number,
			allowedMentions: { parse: [] }
		});
	} catch (error) {
		log('github.announcement_failed', { ticketId: id, issueNumber: number }, error);
		return done(content + ui.failed);
	}
	return done(content);
}
