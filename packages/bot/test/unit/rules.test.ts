import type { ButtonInteraction, ChatInputCommandInteraction, GuildMember, Message } from 'discord.js';
import { beforeEach, expect, it, vi } from 'vitest';

import { rulesButton, rulesCommand } from '../../src/commands/rules.js';
import { handleXp } from '../../src/leveling/leveling.js';
import { restoreRole } from '../../src/leveling/roles.js';
import { canProgress, deadline, gracePeriod, loadRules, onPublication } from '../../src/rules/access.js';
import { languages, panel, reading, snapshot } from '../../src/rules/content.js';
import { transitionMember } from '../../src/rules/transition.js';

const db = vi.hoisted(() => {
	vi.stubEnv('GUILD_ID', 'g');
	for (let n = 0; n < 10; n++) vi.stubEnv('ROLE_LVL' + n, 'r' + n);
	return {
		rulesReminder: { createMany: vi.fn(), update: vi.fn() },
		serverRules: { findFirst: vi.fn(), findUnique: vi.fn() },
		serverRulesAcceptance: { upsert: vi.fn(), findFirst: vi.fn() },
		discordMember: { upsert: vi.fn(), findUnique: vi.fn() }
	};
});
vi.mock('../../src/database/prisma.js', () => ({ prisma: db }));
const add = vi.fn();
const guild = { id: 'g', members: { fetch: vi.fn() }, roles: { cache: new Map([['r2', { id: 'r2' }]]) } };
const member = {
	guild,
	id: 'm',
	user: { username: 'player' },
	joinedAt: new Date(200),
	roles: { cache: new Map(), add }
} as unknown as GuildMember;
const active = {
	version: 1,
	channelId: 'c',
	messageId: 'p',
	content: snapshot,
	publishedAt: new Date(100),
	transitionStartedAt: new Date()
};
const editReply = vi.fn();
const click = (customId: string) =>
	rulesButton({
		customId,
		guild,
		channelId: 'c',
		user: { id: 'm' },
		message: { id: 'p', createdTimestamp: 300, flags: { has: () => true } },
		deferReply: vi.fn(),
		editReply
	} as unknown as ButtonInteraction);
beforeEach(async () => {
	vi.resetAllMocks();
	guild.members.fetch.mockResolvedValue(member);
	db.serverRules.findFirst.mockResolvedValue(active);
	db.serverRules.findUnique.mockResolvedValue(active);
	db.discordMember.findUnique.mockResolvedValue({ xp: 800, level: 2 });
	await loadRules('g');
});
it('keeps existing members without fabricating acceptance', async () => {
	expect(await canProgress({ ...member, joinedAt: new Date(50) } as GuildMember)).toBe(true);
	expect(db.serverRulesAcceptance.upsert).not.toHaveBeenCalled();
});
it('blocks XP, missing members and role restoration before acceptance', async () => {
	expect(await canProgress(null)).toBe(false);
	await handleXp({ guild, member, author: { id: 'm' }, content: 'Bonjour' } as unknown as Message);
	expect(db.discordMember.upsert).not.toHaveBeenCalled();
	expect((await restoreRole(member)).synced).toBe(false);
	expect(add).not.toHaveBeenCalled();
});
it('checks the current membership on rejoin', async () => {
	db.serverRulesAcceptance.findFirst.mockImplementation(({ where }) =>
		where.joinedAt.getTime() === 200 ? { version: 1 } : null
	);
	expect(await canProgress(member)).toBe(true);
	expect(await canProgress({ ...member, joinedAt: new Date(400) } as GuildMember)).toBe(false);
});
it('rejects stale versions and buttons from an earlier membership', async () => {
	await click('rules:accept:2:fr');
	guild.members.fetch.mockResolvedValue({ ...member, joinedAt: new Date(400) });
	await click('rules:accept:1:fr');
	expect(db.serverRulesAcceptance.upsert).not.toHaveBeenCalled();
});
it.each(languages)('shows the published text in %s without granting a role', async l => {
	const row = panel(1, null).components[0].toJSON();
	expect(row.components).toHaveLength(4);
	await click('rules:read:1:' + l);
	const payload = editReply.mock.calls[0][0];
	expect(payload.embeds[0].toJSON().description).toEqual(reading(1, l, snapshot).embeds[0].data.description);
	expect(payload.components[0].toJSON().components[0].custom_id).toBe('rules:accept:1:' + l);
	expect(add).not.toHaveBeenCalled();
});
it('saves before restoring the earned rank and supports retry', async () => {
	db.serverRulesAcceptance.upsert.mockImplementation(() =>
		db.serverRulesAcceptance.findFirst.mockResolvedValue({ version: 1 })
	);
	add.mockRejectedValueOnce(new Error('Discord unavailable'));
	await click('rules:accept:1:fr');
	expect(editReply).toHaveBeenLastCalledWith(expect.stringContaining('Réessaie'));
	await click('rules:accept:1:fr');
	expect(add).toHaveBeenLastCalledWith({ id: 'r2' });
	expect(editReply).toHaveBeenLastCalledWith(expect.stringContaining('✅'));
	expect(db.serverRulesAcceptance.upsert.mock.calls[0][0].where).toEqual(
		db.serverRulesAcceptance.upsert.mock.calls[1][0].where
	);
});
it('does not grant access after a failed database write', async () => {
	db.serverRulesAcceptance.upsert.mockRejectedValueOnce(new Error('db'));
	await expect(click('rules:accept:1:de')).rejects.toThrow('db');
	expect(add).not.toHaveBeenCalled();
});
it('restricts publication to administrators', async () => {
	expect(rulesCommand.data.toJSON().options).toHaveLength(5);
	await rulesCommand.execute({
		deferReply: vi.fn(),
		editReply,
		memberPermissions: { has: () => false }
	} as unknown as ChatInputCommandInteraction);
	expect(db.serverRules.findFirst).not.toHaveBeenCalled();
});

function existing() {
	return {
		...member,
		joinedAt: new Date(1),
		user: { bot: false },
		send: vi.fn(),
		roles: { cache: new Set(['r2', 'fr', 'helper']), remove: vi.fn() }
	} as unknown as GuildMember;
}

it('keeps the original deadline after a restart or republication and stops XP at expiry', async () => {
	const old = existing();
	const end = active.transitionStartedAt.getTime() + gracePeriod;
	vi.spyOn(Date, 'now').mockReturnValue(end - 1);
	expect(await canProgress(old)).toBe(true);
	onPublication({ ...active, version: 2, transitionStartedAt: new Date(end) });
	expect(deadline()).toBe(end);
	await loadRules('g');
	vi.spyOn(Date, 'now').mockReturnValue(end);
	expect(await canProgress(old)).toBe(false);
	expect((await restoreRole(old)).synced).toBe(false);
	db.serverRulesAcceptance.findFirst.mockResolvedValue({ version: 1 });
	expect(await canProgress(old)).toBe(true);
});
it('sends a single reminder despite restarts', async () => {
	const old = existing();
	db.rulesReminder.createMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
	await transitionMember(old, active.publishedAt, 'link', false);
	await transitionMember(old, active.publishedAt, 'link', false);
	expect(old.send).toHaveBeenCalledTimes(1);
	expect(old.send).toHaveBeenCalledWith(expect.stringContaining('link'));
	expect(old.roles.remove).not.toHaveBeenCalled();
});
it('records no delivery for closed DMs', async () => {
	const old = existing();
	vi.mocked(old.send).mockRejectedValueOnce(new Error('closed'));
	db.rulesReminder.createMany.mockResolvedValue({ count: 1 });
	await transitionMember(old, active.publishedAt, 'link', false);
	expect(db.rulesReminder.update).not.toHaveBeenCalled();
});
it('only removes XP roles for unsigned existing members', async () => {
	const old = existing();
	await transitionMember(old, active.publishedAt, 'link', true);
	expect(old.roles.remove).toHaveBeenCalledTimes(1);
	expect(old.roles.remove).toHaveBeenCalledWith('r2');
	expect(db.discordMember.upsert).not.toHaveBeenCalled();
});
it('skips signers, bots and new joins', async () => {
	const old = existing();
	db.serverRulesAcceptance.findFirst.mockResolvedValue({ version: 1 });
	await transitionMember(old, active.publishedAt, 'link', true);
	await transitionMember({ ...old, user: { bot: true } } as GuildMember, active.publishedAt, 'link', true);
	await transitionMember(member, active.publishedAt, 'link', true);
	expect(old.roles.remove).not.toHaveBeenCalled();
	expect(db.serverRulesAcceptance.findFirst).toHaveBeenCalledTimes(1);
});
