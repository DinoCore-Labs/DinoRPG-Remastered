import { PlaceEnum } from '../../enums/PlaceEnum.js';
import { GameEvent } from '../../game/gameEvents.js';
import { Ingredient } from '../../ingredients/ingredientList.js';
import { Item } from '../../items/itemList.js';
import { parseCondition } from '../../utils/conditions/parseConditions.js';
import type { DialogDefinition } from '../dialog.js';

export const stPatrickVisits = [
	{
		id: 'shaun',
		place: PlaceEnum.PORT_DE_PRECHE,
		pos: 'port',
		background: '1',
		frame: 'atchoz',
		item: Item.POTION_IRMA,
		count: 2
	},
	{
		id: 'al',
		place: PlaceEnum.FOSSELAVE,
		pos: 'fosslv',
		background: '2',
		frame: 'simploz',
		item: Item.TICTAC_TICKET,
		count: 1
	},
	{
		id: 'pat',
		place: PlaceEnum.MINES_DE_CORAIL,
		pos: 'corail',
		background: '3',
		frame: 'joyoz',
		ingredient: Ingredient.SUPER_POISSON,
		count: 2
	},
	{
		id: 'ronan',
		place: PlaceEnum.AVANT_POSTE_ROCKY,
		pos: 'svillg',
		background: '3',
		frame: 'neigeoz',
		item: Item.POTION_IRMA,
		count: 3
	}
] as const;

export const stPatrickDialogs = stPatrickVisits.map((visit, index): DialogDefinition => {
	const id = 'stpatrick_' + visit.id;
	const key = 'npc.' + id;

	const active = index === 0 ? 'active(leprechaun)' : '(active(leprechaun)|admin())';

	const pat = visit.id === 'pat';

	const dialog: DialogDefinition = {
		id,
		place: visit.place,
		name: key + '.name',

		cond: parseCondition(`${active}+event(${GameEvent.ST_PATRICK})+pos(${visit.pos})+uvar(stpatrickday,${index + 1})`),

		pnj: {
			image: false,
			gfx: 'leprechaun',
			frame: 'speak',
			background: visit.background
		},

		phases: {
			begin: {
				id: 'begin',
				text: key + '.dialog.begin',
				next: [pat ? 'affts' : 'gift']
			},

			gift: {
				id: 'gift',
				text: key + '.dialog.gift',
				next: ['cool'],
				special: [
					{
						type: 'stPatrickGift'
					}
				]
			},

			cool: {
				id: 'cool',
				text: key + '.dialog.cool',
				next: [],
				fast: true,
				pnj: {
					frame: visit.frame
				}
			}
		},

		links: {
			gift: {
				id: 'gift',
				text: key + '.choice.gift'
			},

			cool: {
				id: 'cool',
				text: key + '.choice.cool',
				cond: parseCondition('uvar(stpatrickclaimed)')
			}
		}
	};

	// Pat possède une phase supplémentaire dans le XML MT.
	if (pat) {
		dialog.phases.affts = {
			id: 'affts',
			text: key + '.dialog.affts',
			next: ['gift']
		};

		dialog.links.affts = {
			id: 'affts',
			text: key + '.choice.affts'
		};
	}

	return dialog;
});
