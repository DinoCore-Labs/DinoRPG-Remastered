import { PlaceEnum } from '@dinorpg/core/models/enums/PlaceEnum.js';
import { Ingredient } from '@dinorpg/core/models/ingredients/ingredientList.js';
import { Item } from '@dinorpg/core/models/items/itemList.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { loadDialogs } from '../../src/Dialog/Controller/dialog.registry.js';
import { listAvailableDialogs, selectDialogLink, startDialog } from '../../src/Dialog/Service/dialog.service.js';
import { prisma } from '../../src/prisma.js';
import { cleanDatabase } from '../helpers/database.js';
import { createTestDinoz } from '../helpers/factories/dinoz.factory.js';
import { createTestUser } from '../helpers/factories/user.factory.js';

beforeAll(() => loadDialogs());

beforeEach(async () => cleanDatabase());

async function player(placeId: PlaceEnum) {
	const { id: userId } = await createTestUser({
		withTutorial: false
	});

	const { id: dinozId } = await createTestDinoz({
		userId,
		placeId,
		canRename: false
	});

	return {
		userId,
		dinozId
	};
}

describe('Saint Patrick', () => {
	it.each([
		[14, 'shaun', PlaceEnum.PORT_DE_PRECHE, Item.POTION_IRMA, 2],
		[15, 'al', PlaceEnum.FOSSELAVE, Item.TICTAC_TICKET, 1],
		[16, 'pat', PlaceEnum.MINES_DE_CORAIL, null, 2],
		[17, 'ronan', PlaceEnum.AVANT_POSTE_ROCKY, Item.POTION_IRMA, 3]
	] as const)('March %i — %s', async (day, name, place, itemId, quantity) => {
		const params = {
			...(await player(place)),
			dialogId: 'stpatrick_' + name,
			now: new Date(Date.UTC(2027, 2, day, 12))
		};

		const { userId, dialogId } = params;

		const visible = async () => (await listAvailableDialogs(params)).some(dialog => dialog.id === dialogId);

		// Le PNJ doit être disponible.
		expect(await visible()).toBe(true);

		let phase = await startDialog(params);

		// Pat possède une phase intermédiaire.
		if (name === 'pat') {
			expect(phase.links.map(link => link.id)).toEqual(['affts']);

			phase = await selectDialogLink({
				...params,
				phaseId: phase.phaseId,
				linkId: 'affts'
			});
		}

		const claim = {
			...params,
			phaseId: phase.phaseId,
			linkId: 'gift'
		};

		// Récupération du cadeau.
		const gift = await selectDialogLink(claim);

		expect(gift.links.map(link => link.id)).toEqual(['cool']);

		// Le PNJ disparaît des actions disponibles.
		expect(await visible()).toBe(false);

		// La dernière réplique reste accessible.
		const finalPhase = await selectDialogLink({
			...params,
			phaseId: 'gift',
			linkId: 'cool'
		});

		expect(finalPhase.fast).toBe(true);

		// Impossible de recommencer le dialogue.
		await expect(startDialog(params)).rejects.toThrow();

		// Impossible de récupérer deux fois le cadeau.
		await expect(selectDialogLink(claim)).rejects.toThrow();

		const row =
			itemId === null
				? await prisma.userIngredients.findFirst({
						where: {
							userId,
							ingredientId: Ingredient.SUPER_POISSON
						}
					})
				: await prisma.userItems.findFirst({
						where: {
							userId,
							itemId
						}
					});

		expect(row?.quantity).toBe(quantity);
	});

	it('uses Paris midnight in development and rejects the wrong location or day', async () => {
		const params = {
			...(await player(PlaceEnum.PORT_DE_PRECHE)),
			dialogId: 'stpatrick_shaun'
		};

		const open = (iso: string) =>
			startDialog({
				...params,
				now: new Date(iso)
			});

		// Avant l'événement.
		await expect(open('2027-03-13T22:59:59Z')).rejects.toThrow();

		// Début de l'événement en Europe/Paris.
		await expect(open('2027-03-13T23:00:00Z')).resolves.toMatchObject({
			phaseId: 'begin'
		});

		// Shaun n'est plus disponible le deuxième jour.
		await expect(open('2027-03-14T23:00:00Z')).rejects.toThrow();

		// Al ne doit pas être disponible au Port de Prêche.
		await expect(
			startDialog({
				...params,
				dialogId: 'stpatrick_al',
				now: new Date('2027-03-15T12:00Z')
			})
		).rejects.toThrow();

		// Après l'événement.
		await expect(open('2027-03-18T12:00Z')).rejects.toThrow();
	});

	it('grants the full gift once per account and allows the next edition', async () => {
		const placeId = PlaceEnum.PORT_DE_PRECHE;

		const params = {
			...(await player(placeId)),
			dialogId: 'stpatrick_shaun',
			phaseId: 'begin',
			linkId: 'gift',
			now: new Date('2027-03-14T12:00Z')
		};

		const { userId } = params;

		const other = await createTestDinoz({
			userId,
			placeId,
			canRename: false
		});

		const itemId = Item.POTION_IRMA;

		// Inventaire volontairement au-dessus de la limite.
		await prisma.userItems.create({
			data: {
				userId,
				itemId,
				quantity: 999
			}
		});

		// Deux Dinoz réclament simultanément le cadeau.
		const results = await Promise.allSettled([
			selectDialogLink(params),

			selectDialogLink({
				...params,
				dinozId: other.id
			})
		]);

		expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);

		// Nouvelle édition l'année suivante.
		await selectDialogLink({
			...params,
			now: new Date('2028-03-14T12:00Z')
		});

		const inventory = await prisma.userItems.findFirstOrThrow({
			where: {
				userId,
				itemId
			}
		});

		// 999 + 2 en 2027 + 2 en 2028.
		expect(inventory.quantity).toBe(1003);
	});
});
