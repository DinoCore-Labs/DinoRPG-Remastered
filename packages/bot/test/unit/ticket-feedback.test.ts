import { type ButtonInteraction, type ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ticketsCommand } from '../../src/commands/tickets.js';
import { messages } from '../../src/i18n/index.js';
import { feedbackPrefix, handleFeedback } from '../../src/tickets/feedback.js';
import { controls } from '../../src/tickets/staff.js';

const db = vi.hoisted(() => ({
	ticket: { findFirst: vi.fn(), update: vi.fn() },
	ticketFeedback: { findFirst: vi.fn() }
}));
vi.mock('../../src/database/prisma.js', () => ({ prisma: db }));
const ticket = {
	id: 42,
	type: 'BUG',
	priority: 'NORMAL',
	authorId: 'user',
	status: 'RESOLVED',
	closedAfterResolution: false,
	assignedToId: 'mod',
	updatedAt: new Date(100),
	feedback: null
} as const;
function interaction(submit = true) {
	return {
		guildId: 'g',
		channelId: 'ch',
		message: { id: 'm' },
		user: { id: 'user' },
		locale: 'fr',
		customId: feedbackPrefix + '42' + (submit ? ':100' : ''),
		isButton: () => !submit,
		isModalSubmit: () => submit,
		deferred: false,
		deferReply: vi.fn(async function (this: { deferred: boolean }) {
			this.deferred = true;
		}),
		reply: vi.fn(),
		showModal: vi.fn(),
		editReply: vi.fn(),
		fields: { getStringSelectValues: () => ['4'], getTextInputValue: () => '  private  ' }
	};
}
const run = (i: ReturnType<typeof interaction>) => handleFeedback(i as unknown as ButtonInteraction);
beforeEach(() => {
	vi.resetAllMocks();
	vi.stubEnv('GUILD_ID', 'g');
	db.ticket.findFirst.mockResolvedValue(ticket);
});
afterEach(() => {
	vi.unstubAllEnvs();
});
it('offers ratings only for resolutions and their archives', () => {
	const has = (status: 'RESOLVED' | 'CLOSED' | 'OPEN', closedAfterResolution: boolean) =>
		JSON.stringify(controls({ ...ticket, status, closedAfterResolution }).components).includes(feedbackPrefix);
	expect(has('RESOLVED', false)).toBe(true);
	expect(has('CLOSED', true)).toBe(true);
	expect(has('CLOSED', false)).toBe(false);
	expect(has('OPEN', true)).toBe(false);
});
it.each(['fr', 'en-US', 'de', 'es-ES'])('offers five choices with an optional comment in %s', async locale => {
	const i = interaction(false);
	i.locale = locale;
	await run(i);
	const form = i.showModal.mock.calls[0][0].toJSON();
	expect(form.title).toContain(messages(locale).feedbackRate);
	expect(form.custom_id).toBe(feedbackPrefix + '42:100');
	expect(form.components[0].component.options.map((o: { value: string }) => o.value)).toEqual([
		'1',
		'2',
		'3',
		'4',
		'5'
	]);
	expect(form.components[1].component.required).toBe(false);
	expect(db.ticket.findFirst.mock.calls[0][0].where).toEqual({
		guildId: 'g',
		channelId: 'ch',
		controlsId: 'm',
		id: 42
	});
});
it.each([true, false])('checks authorship at both stages (submit=%s)', async submit => {
	const i = interaction(submit);
	i.user.id = 'mod';
	await run(i);
	expect(i.showModal).not.toHaveBeenCalled();
	expect(db.ticket.update).not.toHaveBeenCalled();
	if (submit) expect(i.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
	else expect(i.reply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral, content: messages().feedbackOnly });
});
it('rejects invalid scores and comments before writing', async () => {
	for (const values of [[], ['0'], ['6'], ['3.5'], ['2', '4']]) {
		const i = interaction();
		i.fields.getStringSelectValues = () => values;
		await run(i);
	}
	const i = interaction();
	i.fields.getTextInputValue = () => 'x'.repeat(1001);
	await run(i);
	expect(db.ticket.update).not.toHaveBeenCalled();
});
it('checks server, eligibility, version and duplicate feedback', async () => {
	const foreign = interaction();
	foreign.guildId = 'other';
	await run(foreign);
	expect(db.ticket.findFirst).not.toHaveBeenCalled();
	for (const patch of [
		{ status: 'OPEN' },
		{ status: 'CLOSED' },
		{ updatedAt: new Date(120) },
		{ feedback: { ticketId: 42 } }
	]) {
		db.ticket.findFirst.mockResolvedValueOnce({ ...ticket, ...patch });
		await run(interaction());
	}
	expect(db.ticket.update).not.toHaveBeenCalled();
});
it('stores category and moderator without echoing the comment', async () => {
	const i = interaction();
	await run(i);
	expect(db.ticket.update.mock.calls[0][0]).toMatchObject({
		where: {
			authorId: 'user',
			feedback: null,
			updatedAt: ticket.updatedAt,
			status: 'RESOLVED',
			channelId: 'ch',
			controlsId: 'm'
		},
		data: { feedback: { create: { type: 'BUG', moderatorId: 'mod', rating: 4, comment: 'private' } } }
	});
	expect(i.editReply).toHaveBeenCalledWith(messages().feedbackThanks);
});
it('accepts a score without a comment on a resolved archive', async () => {
	db.ticket.findFirst.mockResolvedValue({
		...ticket,
		status: 'CLOSED',
		closedAfterResolution: true,
		assignedToId: null
	});
	const i = interaction();
	i.fields.getTextInputValue = () => ' ';
	await run(i);
	expect(db.ticket.update.mock.calls[0][0].data.feedback.create).toMatchObject({ moderatorId: null, comment: null });
});
it.each(['P2002', 'P2025'])('handles competing submissions (%s)', async code => {
	db.ticket.update.mockRejectedValueOnce({ code });
	const i = interaction();
	await run(i);
	expect(i.editReply).toHaveBeenCalledWith(code === 'P2002' ? messages().feedbackAlready : messages().stale);
});
it('allows only administrators to read comments in an ephemeral file', async () => {
	const i = {
		...interaction(),
		options: { getSubcommand: () => 'avis', getInteger: () => 42 },
		memberPermissions: { has: () => false }
	};
	const execute = () => ticketsCommand.execute(i as unknown as ChatInputCommandInteraction);
	await execute();
	expect(db.ticketFeedback.findFirst).not.toHaveBeenCalled();
	i.memberPermissions.has = () => true;
	db.ticketFeedback.findFirst.mockResolvedValue({ rating: 3, createdAt: new Date(), comment: 'private' });
	await execute();
	expect(i.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
	expect(db.ticketFeedback.findFirst.mock.calls[0][0].where).toEqual({ ticketId: 42, ticket: { guildId: 'g' } });
	const response = i.editReply.mock.calls[1][0];
	expect(response.content).not.toContain('private');
	expect(response.files[0].attachment.toString()).toBe('private');
});
