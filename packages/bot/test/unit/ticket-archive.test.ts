import { type ButtonInteraction, PermissionFlagsBits as P, type TextChannel } from 'discord.js';
import { expect, it, vi } from 'vitest';

import { archivePermissions, confirmClose } from '../../src/tickets/archive.js';
import { controls, handleStaff, staffPrefix } from '../../src/tickets/staff.js';

const db = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn() }));
vi.mock('../../src/database/prisma.js', () => ({ prisma: { ticket: db, ticketHistory: db } }));

function channel(rows: { id: string; allow: bigint; deny: bigint }[]) {
	return {
		guild: { id: 'g' },
		client: { user: { id: 'bot' } },
		permissionOverwrites: {
			cache: new Map(rows.map(r => [r.id, { id: r.id, allow: { bitfield: r.allow }, deny: { bitfield: r.deny } }]))
		}
	} as unknown as TextChannel;
}
it.each([true, false])('conserve la visibilité publique=%s pendant le cycle', visible => {
	const access = P.ViewChannel | P.ReadMessageHistory;
	const original = channel([
		{ id: 'g', allow: visible ? access : 0n, deny: visible ? P.SendMessages : P.ViewChannel },
		{ id: 'a', allow: access | P.SendMessages | P.AttachFiles, deny: 0n },
		{ id: 'bot', allow: access | P.SendMessages, deny: 0n }
	]);
	const { previous, next, backup } = archivePermissions(original, null);
	expect(next[0].allow & access).toBe(previous[0].allow & access);
	expect(next[0].deny & P.ViewChannel).toBe(previous[0].deny & P.ViewChannel);
	expect(next[1].deny & P.SendMessages).toBe(P.SendMessages);
	expect(next[1].allow & P.AttachFiles).toBe(0n);
	expect(next[2]).toEqual(previous[2]);
	expect(archivePermissions(channel(next), backup).next).toEqual(previous);
});
it('ne rétablit pas un accès de lecture supprimé pendant la fermeture', () => {
	const { next, backup } = archivePermissions(channel([{ id: 'g', allow: P.ViewChannel, deny: 0n }]), null);
	next[0].allow = 0n;
	next[0].deny |= P.ViewChannel;
	expect(archivePermissions(channel(next), backup).next[0].deny).toBe(P.ViewChannel);
});
it('refuse un salon sans règle everyone', () => {
	expect(() => archivePermissions(channel([]), null)).toThrow();
});
it.each(['archive:yes', 'archive:no', 'timeout'])('confirmation %s', async customId => {
	const answer = { customId, deferUpdate: vi.fn() };
	const wait = customId === 'timeout' ? vi.fn().mockRejectedValue(new Error()) : vi.fn().mockResolvedValue(answer);
	const editReply = vi.fn().mockResolvedValue({ awaitMessageComponent: wait });
	const response = await confirmClose({ user: { id: 'staff' }, editReply } as unknown as ButtonInteraction, 4);
	expect(Boolean(response)).toBe(customId === 'archive:yes');
	expect(wait.mock.calls[0][0].filter({ user: { id: 'other' } })).toBe(false);
	expect(wait.mock.calls[0][0].time).toBe(60000);
});
it.each(['CLOSED', 'RESOLVED'] as const)('propose la bonne action pour %s', status => {
	const rows = controls({ id: 42, status, assignedToId: 'staff', priority: 'NORMAL' }).components;
	expect(rows[2].toJSON().components[0]).toMatchObject({
		custom_id: staffPrefix + '42:' + (status === 'CLOSED' ? 'reopen' : 'close')
	});
});
it.each([false, true])('historique réservé au staff, autorisation=%s', async allowed => {
	db.findFirst.mockResolvedValue({ controlsId: 'm', category: { staffRoleId: 'staff' } });
	db.findMany.mockReset().mockResolvedValue([{ action: 'CLOSED', actorId: 'staff', createdAt: new Date() }]);
	const editReply = vi.fn();
	await handleStaff({
		guildId: 'g',
		channelId: 'c',
		message: { id: 'm' },
		customId: staffPrefix + '42:history',
		member: { roles: allowed ? ['staff'] : [] },
		deferReply: vi.fn(),
		editReply
	} as unknown as ButtonInteraction);
	expect(db.findMany).toHaveBeenCalledTimes(allowed ? 1 : 0);
	if (allowed) expect(editReply.mock.calls[0][0].files[0].attachment.toString()).toContain('Fermeture');
});
