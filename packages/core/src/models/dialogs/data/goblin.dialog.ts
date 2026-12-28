import { PlaceEnum as P } from '../../enums/PlaceEnum.js';
import { GameEvent } from '../../game/gameEvents.js';
import { parseCondition } from '../../utils/conditions/parseConditions.js';
import { DialogDefinition } from '../dialog.js';

export const GOBLIN_CALENDAR = [
	[P.LAC_CELESTE, 'atchoz', '7', 'xmtix'],
	[P.AVANT_POSTE_VEGETOX, 'simploz', '2', 'xmtix'],
	[P.SYPHON_SIFFLEUR, 'neigeoz', '5', 'xmtix'],
	[P.PAPY_JOE, 'joyoz', '1', 'xmtix'],
	[P.CINEMA_PARADINO, 'proz', '4', 'paques'],
	[P.DEVOREUSE_DE_L_EST, 'grinchoz', '6', 'xmtix'],
	[P.PLACE_DU_MARCHE, 'magiciendoz', '6', 'xmtix'],
	[P.COLLINES_HANTEES, 'dormoz', '5', 'xmtix'],
	[P.ILE_WAIKIKI, 'timidoz', '7', 'remed2'],
	[P.REPAIRE_DU_VENERABLE, 'blanchoz', '1', 'remed2'],
	[P.PORTE_DE_SYLVENOIRE, 'atchoz', '7', 'remed2'],
	[P.PORT_DE_PRECHE, 'simploz', '1', 'xmtix'],
	[P.COLLINES_ESCARPEES, 'neigeoz', '1', 'remed2'],
	[P.FORGES_DU_GTC, 'joyoz', '6', 'xmtix'],
	[P.CHEMIN_GLAUQUE, 'proz', '4', 'xmtix'],
	[P.FOUTAINE_DE_JOUVENCE, 'grinchoz', '4', 'xmtix'],
	[P.CROISEE_DES_NOMADES, 'magiciendoz', '6', 'tix'],
	[P.TETE_DE_L_ILE, 'dormoz', '1', 'tix'],
	[P.FLEUVE_JUMIN, 'timidoz', '5', 'tictac'],
	[P.CAMP_KORGON, 'blanchoz', '1', 'paques'],
	[P.DEVOREUSE_DE_L_OUEST, 'atchoz', '3', 'paques'],
	[P.FOSSELAVE, 'simploz', '1', 'xmtix'],
	[P.SYPHON_SIFFLEUR, 'neigeoz', '3', 'tix'],
	[P.PORT_MONSTRUEUX, 'joyoz', '4', 'xmtix'],
	[P.PLAINES_ENNEIGEES, 'proz', '1', 'tix']
] as const;

export type GoblinReward = (typeof GOBLIN_CALENDAR)[number][3];

export function getGoblinDialogId(day: number): string {
	return `goblin_${day}`;
}

export const goblinDialogs: DialogDefinition[] = GOBLIN_CALENDAR.map(([place, frame, background, reward], index) => {
	const day = index + 1;
	return {
		id: getGoblinDialogId(day),
		place,
		name: `npc.goblin.names.${frame}`,
		first: 'begin',
		cond: parseCondition(`event(${GameEvent.CHRISTMAS})`),
		pnj: {
			gfx: 'lutin',
			image: false,
			frame,
			background
		},
		phases: {
			begin: {
				id: 'begin',
				text: 'npc.goblin.dialog.begin',
				next: ['gift']
			},
			gift: {
				id: 'gift',
				text: `npc.goblin.dialog.${reward}`,
				next: ['cool']
			},
			cool: {
				id: 'cool',
				text: 'npc.goblin.dialog.cool',
				fast: true
			}
		},
		links: {
			gift: {
				id: 'gift',
				text: 'npc.goblin.choice.gift'
			},
			cool: {
				id: 'cool',
				text: 'npc.goblin.choice.cool'
			}
		}
	};
});
