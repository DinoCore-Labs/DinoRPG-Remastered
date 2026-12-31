import type { ButtonInteraction, ChatInputCommandInteraction } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { configure } from '../../src/tickets/config.js';
import { controls, handleStaff, staffPrefix } from '../../src/tickets/staff.js';

const db = vi.hoisted(() => ({ upsert: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() }));
vi.mock('../../src/database/prisma.js', () => ({
	prisma: { suggestionBoard: db, suggestionCard: db, ticket: db, ticketCategory: db }
}));
const ticket = {
	id: 4,
	controlsId: 'm',
	status: 'CLAIMED' as const,
	priority: 'NORMAL' as const,
	assignedToId: 'staff',
	category: { staffRoleId: 'support' }
};
const edit = vi.fn();
const click = (key: string, roles = ['support'], admin = false) =>
	handleStaff({
		customId: staffPrefix + '4:' + key,
		channelId: 'c',
		guildId: 'g',
		user: { id: 'staff' },
		member: { roles },
		memberPermissions: { has: () => admin },
		deferReply: vi.fn(),
		editReply: (s: string) => s,
		message: { edit, id: 'm' },
		isStringSelectMenu: () => key === 'priority',
		values: ['HIGH']
	} as unknown as ButtonInteraction);
beforeEach(() => {
	vi.resetAllMocks();
	db.findFirst.mockResolvedValue(ticket);
	db.update.mockResolvedValue(ticket);
});
it('refuse les autres joueurs et les anciens rôles', async () => {
	await click('resolve', ['old']);
	expect(db.update).not.toHaveBeenCalled();
});
it('vérifie le salon et le serveur', async () => {
	db.findFirst.mockResolvedValue(null);
	await click('work');
	expect(db.findFirst).toHaveBeenCalledWith(
		expect.objectContaining({ where: { id: 4, channelId: 'c', guildId: 'g' } })
	);
	expect(db.update).not.toHaveBeenCalled();
});
it('attribue un ticket libre', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, status: 'OPEN', assignedToId: null });
	await click('claim');
	expect(db.update.mock.calls[0][0].data).toMatchObject({ assignedToId: 'staff', status: 'CLAIMED' });
});
it.each([
	['release', 'OPEN'],
	['work', 'IN_PROGRESS'],
	['wait', 'WAITING_USER'],
	['resolve', 'RESOLVED']
])('historise %s', async (key, status) => {
	await click(key);
	expect(db.update.mock.calls[0][0].data).toMatchObject({
		status,
		history: { create: { actorId: 'staff', fromStatus: 'CLAIMED', toStatus: status } }
	});
});
it('permet une intervention administrateur sur un ticket attribué', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, assignedToId: 'other' });
	await click('release');
	expect(db.update).not.toHaveBeenCalled();
	await click('release', [], true);
	expect(db.update.mock.calls[0][0].data.assignedToId).toBeNull();
});
it('modifie la priorité', async () => {
	await click('priority');
	expect(db.update.mock.calls[0][0].data).toMatchObject({
		priority: 'HIGH',
		history: { create: { action: 'PRIORITY_CHANGED' } }
	});
});
it('ne publie pas de faux succès après conflit', async () => {
	db.update.mockRejectedValue({ code: 'P2025' });
	expect(await click('work')).toContain('changer');
	expect(edit).not.toHaveBeenCalled();
});
it.each(['CLOSED', 'RESOLVED'] as const)('verrouille les actions pour %s', async status => {
	db.findFirst.mockResolvedValue({ ...ticket, status });
	await click('work');
	expect(db.update).not.toHaveBeenCalled();
	for (const row of controls({ ...ticket, status }).components.slice(0, 2))
		for (const component of row.toJSON().components) expect(component.disabled).toBe(true);
});
const config = (id: string) =>
	configure({
		guildId: 'g',
		options: { getString: () => 'BUG', getRole: () => ({ id }), getChannel: () => null, getBoolean: () => null }
	} as unknown as ChatInputCommandInteraction);
it('refuse le rôle everyone', async () => {
	await config('g');
	expect(db.update).not.toHaveBeenCalled();
});
it('enregistre le rôle par catégorie', async () => {
	await config('support');
	expect(db.update.mock.calls[0][0]).toMatchObject({ where: { type: 'BUG' }, data: { staffRoleId: 'support' } });
});

it('restricts acceptance to staff in the original suggestion ticket', async () => {
	const suggestion = { ...ticket, controlsId: 'm', type: 'SUGGESTION' as const, publicAtCreation: true };
	db.findFirst.mockResolvedValue(suggestion);
	db.findUnique.mockResolvedValue({ guildId: 'g' });
	expect(controls(suggestion).components[2].toJSON().components).toHaveLength(5);
	await click('accept', []);
	expect(db.update).not.toHaveBeenCalled();
	await click('accept');
	expect(db.update.mock.calls[0][0]).toMatchObject({
		where: {
			id: 4,
			type: 'SUGGESTION',
			controlsId: 'm',
			assignedToId: 'staff',
			githubIssue: null,
			githubPendingAt: null
		},
		data: { suggestionCard: { upsert: { create: { guildId: 'g', phase: 'ACCEPTED' }, update: { phase: 'ACCEPTED' } } } }
	});
});
it('rejects actions on superseded panels', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, controlsId: 'replacement' });
	for (const key of ['priority', 'work', 'close', 'accept', 'github']) await click(key);
	expect(db.update).not.toHaveBeenCalled();
	expect(edit).not.toHaveBeenCalled();
});
it('keeps recovery available while a GitHub publication is uncertain', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, githubPendingAt: new Date() });
	for (const key of ['resolve', 'close']) expect(await click(key)).toContain('GitHub');
	expect(db.update).not.toHaveBeenCalled();
});
it('does not confirm a stale suggestion acceptance', async () => {
	db.findFirst.mockResolvedValue({ ...ticket, type: 'SUGGESTION', publicAtCreation: true });
	db.findUnique.mockResolvedValue({ guildId: 'g' });
	db.update.mockRejectedValue({ code: 'P2025' });
	expect(await click('accept')).toContain('changer');
});
