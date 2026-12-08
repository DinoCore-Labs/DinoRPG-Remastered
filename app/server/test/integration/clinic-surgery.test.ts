import { CLINIC_SURGERY_COOLDOWN_MS } from '@dinorpg/core/models/clinic/clinicSurgery.js';
import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DinozState } from '../../../prisma/index.js';
import { beginClinicSurgery, finishClinicSurgeryIfReady } from '../../src/Clinic/Service/clinicSurgery.service.js';
import { loadDialogs } from '../../src/Dialog/Controller/dialog.registry.js';
import { selectDialogLink, startDialog } from '../../src/Dialog/Service/dialog.service.js';
import { prisma } from '../../src/prisma.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestDinoz } from '../helpers/factories/dinoz.factory.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

beforeAll(() => loadDialogs());
beforeEach(() => cleanDatabase());

async function setup(userId: string, completed = true) {
	const clan = await prisma.clan.create({ data: { name: `ClinicSurgery-${userId}`, leaderId: userId, langs: [] } });
	await prisma.clanMember.create({ data: { userId, clanId: clan.id } });
	await prisma.user.update({ where: { id: userId }, data: { clanId: clan.id } });
	await prisma.clanActionProgress.create({
		data: {
			clanId: clan.id,
			actionKey: 'hopita',
			progress: completed ? 600 : 599,
			completedAt: completed ? new Date() : null
		}
	});
	await prisma.userScenario.create({ data: { userId, scenarioKey: 'clinik', progression: 8 } });
	return clan;
}

async function eligibleDinoz(userId: string) {
	return createTestDinoz({
		userId,
		canRename: false,
		placeId: PlaceEnum.CLINIQUE,
		display: '00AAAAAAAAAAA111',
		life: 52,
		maxLife: 100
	});
}

async function operateViaAnna(userId: string, dinozId: number) {
	const begin = await startDialog({ userId, dinozId, dialogId: 'clinic_anna_services' });
	expect(begin.links.some(link => link.id === 'ope')).toBe(true);
	const warning = await selectDialogLink({
		userId,
		dinozId,
		dialogId: 'clinic_anna_services',
		phaseId: 'begin',
		linkId: 'ope'
	});
	expect(warning.links.some(link => link.id === 'oui')).toBe(true);
	return selectDialogLink({ userId, dinozId, dialogId: 'clinic_anna_services', phaseId: 'ope', linkId: 'oui' });
}

describe('Anna Tomie — cosmetic surgery', () => {
	it('allows surgery without subscription requirements', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const dinoz = await eligibleDinoz(user.id);
		const dialog = await startDialog({ userId: user.id, dinozId: dinoz.id, dialogId: 'clinic_anna_services' });
		expect(dialog.links.some(link => link.id === 'ope')).toBe(true);
		await prisma.$transaction(tx => beginClinicSurgery(tx, user.id, dinoz.id));
		const pending = await prisma.dinozSurgery.findUniqueOrThrow({ where: { dinozId: dinoz.id } });
		expect(pending.finishedAt).toBeNull();
	});

	it('returns a stable 409 without internal diagnostic details', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const dinoz = await eligibleDinoz(user.id);
		await prisma.dinoz.update({ where: { id: dinoz.id }, data: { placeId: PlaceEnum.DINOVILLE } });
		await expect(prisma.$transaction(tx => beginClinicSurgery(tx, user.id, dinoz.id))).rejects.toMatchObject({
			code: 'clinic.surgeryDinozUnavailable',
			statusCode: 409,
			params: undefined
		});
		await prisma.dinoz.update({ where: { id: dinoz.id }, data: { placeId: PlaceEnum.CLINIQUE, display: 'invalid' } });
		await expect(prisma.$transaction(tx => beginClinicSurgery(tx, user.id, dinoz.id))).rejects.toMatchObject({
			code: 'clinic.surgeryDinozUnavailable',
			statusCode: 409,
			params: undefined
		});
	});

	it('starts after explicit consent, immobilises one hour, then replaces only the visual display', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const dinoz = await eligibleDinoz(user.id);
		const confirmation = await operateViaAnna(user.id, dinoz.id);
		expect(confirmation.phaseId).toBe('oui');
		const pending = await prisma.dinoz.findUniqueOrThrow({ where: { id: dinoz.id } });
		expect(pending.state).toBe(DinozState.clinic);
		expect(pending.display).toBe(dinoz.display);
		expect(pending.life).toBe(52);
		const surgery = await prisma.dinozSurgery.findUniqueOrThrow({ where: { dinozId: dinoz.id } });
		expect(surgery.readyAt.getTime() - surgery.startedAt.getTime()).toBe(3_600_000);
		expect(surgery.newDisplay).not.toBe(dinoz.display);
		expect(
			await prisma.$transaction(tx =>
				finishClinicSurgeryIfReady(tx, user.id, dinoz.id, new Date(surgery.readyAt.getTime() - 1))
			)
		).toBe(false);
		expect(await prisma.$transaction(tx => finishClinicSurgeryIfReady(tx, user.id, dinoz.id, surgery.readyAt))).toBe(
			true
		);
		expect(await prisma.$transaction(tx => finishClinicSurgeryIfReady(tx, user.id, dinoz.id, surgery.readyAt))).toBe(
			false
		);
		const after = await prisma.dinoz.findUniqueOrThrow({ where: { id: dinoz.id } });
		expect(after.state).toBeNull();
		expect(after.stateTimer).toBeNull();
		expect(after.display).toBe(surgery.newDisplay);
		expect(after.life).toBe(dinoz.life);
		expect(after.raceId).toBe(dinoz.raceId);
		expect(after.level).toBe(dinoz.level);
		expect(after.experience).toBe(dinoz.experience);
	});

	it('completes an operation started before a clan change', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const dinoz = await eligibleDinoz(user.id);
		await prisma.$transaction(tx => beginClinicSurgery(tx, user.id, dinoz.id));
		const surgery = await prisma.dinozSurgery.findUniqueOrThrow({ where: { dinozId: dinoz.id } });
		await prisma.clanMember.delete({ where: { userId: user.id } });
		await prisma.user.update({ where: { id: user.id }, data: { clanId: null } });
		expect(await prisma.$transaction(tx => finishClinicSurgeryIfReady(tx, user.id, dinoz.id, surgery.readyAt))).toBe(
			true
		);
		expect((await prisma.dinoz.findUniqueOrThrow({ where: { id: dinoz.id } })).display).toBe(surgery.newDisplay);
	});

	it('enforces a thirty-day surgery cooldown across all player Dinoz', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const first = await eligibleDinoz(user.id);
		const second = await eligibleDinoz(user.id);
		const now = new Date();
		await prisma.$transaction(tx => beginClinicSurgery(tx, user.id, first.id, now));
		const scenario = await prisma.userScenario.findUniqueOrThrow({
			where: {
				scenarioKey_userId: {
					scenarioKey: 'clinic_surgery',
					userId: user.id
				}
			}
		});
		expect(scenario.progression).toBe(1);
		expect(scenario.updatedAt).toEqual(now);
		const surgery = await prisma.dinozSurgery.findUniqueOrThrow({
			where: { dinozId: first.id }
		});
		await prisma.$transaction(tx => finishClinicSurgeryIfReady(tx, user.id, first.id, surgery.readyAt));
		// The first Dinoz cannot undergo another surgery.
		await expect(
			prisma.$transaction(tx => beginClinicSurgery(tx, user.id, first.id, surgery.readyAt))
		).rejects.toMatchObject({
			code: 'clinic.surgeryCooldown',
			statusCode: 409
		});
		// The second Dinoz is also blocked.
		await expect(
			prisma.$transaction(tx => beginClinicSurgery(tx, user.id, second.id, surgery.readyAt))
		).rejects.toMatchObject({
			code: 'clinic.surgeryCooldown',
			statusCode: 409
		});
		// Exactly thirty days after the previous operation.
		const availableAt = new Date(now.getTime() + CLINIC_SURGERY_COOLDOWN_MS);
		await prisma.$transaction(tx => beginClinicSurgery(tx, user.id, second.id, availableAt));
		const newSurgery = await prisma.dinozSurgery.findUniqueOrThrow({
			where: { dinozId: second.id }
		});
		expect(newSurgery.finishedAt).toBeNull();
		const updatedScenario = await prisma.userScenario.findUniqueOrThrow({
			where: {
				scenarioKey_userId: {
					scenarioKey: 'clinic_surgery',
					userId: user.id
				}
			}
		});
		expect(updatedScenario.progression).toBe(1);
		expect(updatedScenario.updatedAt).toEqual(availableAt);
	});

	it('hides surgery for all player Dinoz until the cooldown expires', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const first = await eligibleDinoz(user.id);
		const second = await eligibleDinoz(user.id);
		const dialogId = 'clinic_anna_services';
		const initialDialog = await startDialog({
			userId: user.id,
			dinozId: first.id,
			dialogId
		});
		expect(initialDialog.links.some(link => link.id === 'ope')).toBe(true);
		await operateViaAnna(user.id, first.id);
		const surgery = await prisma.dinozSurgery.findUniqueOrThrow({
			where: { dinozId: first.id }
		});
		await prisma.$transaction(tx => finishClinicSurgeryIfReady(tx, user.id, first.id, surgery.readyAt));
		// Both Dinoz must have the surgery option hidden.
		for (const dinoz of [first, second]) {
			const dialog = await startDialog({
				userId: user.id,
				dinozId: dinoz.id,
				dialogId,
				now: surgery.readyAt
			});
			expect(dialog.links.some(link => link.id === 'ope')).toBe(false);
			// Other clinic services remain accessible.
			expect(dialog.links.some(link => link.id === 'liste')).toBe(true);
			expect(dialog.links.some(link => link.id === 'offre')).toBe(true);
		}
		// A stale confirmation cannot bypass the account cooldown.
		await expect(
			selectDialogLink({
				userId: user.id,
				dinozId: second.id,
				dialogId,
				phaseId: 'ope',
				linkId: 'oui',
				now: surgery.readyAt
			})
		).rejects.toMatchObject({
			code: 'clinic.surgeryCooldown',
			statusCode: 409
		});
		const availableAt = new Date(surgery.startedAt.getTime() + CLINIC_SURGERY_COOLDOWN_MS);
		const beforeExpiry = await startDialog({
			userId: user.id,
			dinozId: second.id,
			dialogId,
			now: new Date(availableAt.getTime() - 1)
		});
		expect(beforeExpiry.links.some(link => link.id === 'ope')).toBe(false);
		const availableDialog = await startDialog({
			userId: user.id,
			dinozId: second.id,
			dialogId,
			now: availableAt
		});
		expect(availableDialog.links.some(link => link.id === 'ope')).toBe(true);
		const scenario = await prisma.userScenario.findUniqueOrThrow({
			where: {
				scenarioKey_userId: {
					scenarioKey: 'clinic_surgery',
					userId: user.id
				}
			}
		});
		expect(scenario.progression).toBe(0);
	});

	it('prevents simultaneous surgeries on different Dinoz of the same account', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const first = await eligibleDinoz(user.id);
		const second = await eligibleDinoz(user.id);
		const now = new Date();
		const outcomes = await Promise.allSettled([
			prisma.$transaction(tx => beginClinicSurgery(tx, user.id, first.id, now), { maxWait: 5_000, timeout: 30_000 }),
			prisma.$transaction(tx => beginClinicSurgery(tx, user.id, second.id, now), { maxWait: 5_000, timeout: 30_000 })
		]);
		expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		expect(outcomes.filter(result => result.status === 'rejected')).toHaveLength(1);
		const surgeries = await prisma.dinozSurgery.count({
			where: { userId: user.id }
		});
		expect(surgeries).toBe(1);
	});

	it('does not share the surgery cooldown between different accounts', async () => {
		const firstUser = await createTestUser({ withTutorial: false });
		const secondUser = await createTestUser({ withTutorial: false });
		await setup(firstUser.id);
		await setup(secondUser.id);
		const first = await eligibleDinoz(firstUser.id);
		const second = await eligibleDinoz(secondUser.id);
		const now = new Date();
		await prisma.$transaction(tx => beginClinicSurgery(tx, firstUser.id, first.id, now));
		const dialog = await startDialog({
			userId: secondUser.id,
			dinozId: second.id,
			dialogId: 'clinic_anna_services',
			now
		});
		expect(dialog.links.some(link => link.id === 'ope')).toBe(true);
		await prisma.$transaction(tx => beginClinicSurgery(tx, secondUser.id, second.id, now));
		expect(
			await prisma.dinozSurgery.count({
				where: {
					userId: {
						in: [firstUser.id, secondUser.id]
					}
				}
			})
		).toBe(2);
	});

	it('refuses unbuilt clinic, foreign ownership and unavailable Dinoz', async () => {
		const user = await createTestUser({ withTutorial: false });
		const other = await createTestUser({ withTutorial: false });
		const clan = await setup(user.id, false);
		const dinoz = await eligibleDinoz(user.id);
		await expect(prisma.$transaction(tx => beginClinicSurgery(tx, user.id, dinoz.id))).rejects.toThrow();
		await prisma.clanActionProgress.update({
			where: { clanId_actionKey: { clanId: clan.id, actionKey: 'hopita' } },
			data: { progress: 600, completedAt: new Date() }
		});
		await expect(prisma.$transaction(tx => beginClinicSurgery(tx, other.id, dinoz.id))).rejects.toThrow();
		await prisma.dinoz.update({ where: { id: dinoz.id }, data: { state: DinozState.resting } });
		await expect(prisma.$transaction(tx => beginClinicSurgery(tx, user.id, dinoz.id))).rejects.toThrow();
		expect(await prisma.dinozSurgery.findUnique({ where: { dinozId: dinoz.id } })).toBeNull();
	});

	it('allows declining the operation without any state change', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const dinoz = await eligibleDinoz(user.id);
		await startDialog({ userId: user.id, dinozId: dinoz.id, dialogId: 'clinic_anna_services' });
		const refusal = await selectDialogLink({
			userId: user.id,
			dinozId: dinoz.id,
			dialogId: 'clinic_anna_services',
			phaseId: 'ope',
			linkId: 'non'
		});
		expect(refusal.phaseId).toBe('non');
		expect(await prisma.dinozSurgery.findUnique({ where: { dinozId: dinoz.id } })).toBeNull();
	});

	it('is safe against two simultaneous confirmed requests', async () => {
		const user = await createTestUser({ withTutorial: false });
		await setup(user.id);
		const dinoz = await eligibleDinoz(user.id);
		const outcomes = await Promise.allSettled([
			prisma.$transaction(tx => beginClinicSurgery(tx, user.id, dinoz.id), { maxWait: 5_000, timeout: 30_000 }),
			prisma.$transaction(tx => beginClinicSurgery(tx, user.id, dinoz.id), { maxWait: 5_000, timeout: 30_000 })
		]);
		expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
		expect(outcomes.filter(result => result.status === 'rejected')).toHaveLength(1);
	});
});
