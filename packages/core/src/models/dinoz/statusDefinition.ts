import { DinozStatusId } from './statusList.js';

export interface DinozStatusDefinition {
	readonly key: string;
	readonly icon: string | null;
	readonly displayed: boolean;
	readonly adminEditable: boolean;
}

export interface DinozStatusInfo extends DinozStatusDefinition {
	readonly id: DinozStatusId;
}

const visible = (key: string, icon = key): DinozStatusDefinition => ({
	key,
	icon: `fx_${icon}`,
	displayed: true,
	adminEditable: true
});

const hidden = (key: string, adminEditable = true): DinozStatusDefinition => ({
	key,
	icon: null,
	displayed: false,
	adminEditable
});

export const DINOZ_STATUS_DEFINITIONS: Readonly<Record<DinozStatusId, DinozStatusDefinition>> = {
	[DinozStatusId.BUOY]: visible('bouee'),
	[DinozStatusId.CLIMBING_GEAR]: visible('matesc'),
	[DinozStatusId.LANTERN]: visible('lantrn'),
	[DinozStatusId.SHOVEL]: visible('pelle'),
	[DinozStatusId.ENHANCED_SHOVEL]: visible('pelle2'),
	[DinozStatusId.BROKEN_SHOVEL]: visible('brkpel'),
	[DinozStatusId.BROKEN_ENHANCED_SHOVEL]: visible('brkpe2', 'brkpel2'),
	[DinozStatusId.SWAMP_MUD]: visible('marais'),
	[DinozStatusId.PURE_WATER]: visible('wpure'),
	[DinozStatusId.BASALT_SHARD]: visible('basalt'),
	[DinozStatusId.ZORS_GLOVE]: visible('gant'),
	[DinozStatusId.ZENBRO]: hidden('zenbro'),
	[DinozStatusId.NENUPHAR_LEAF]: visible('nenuph'),
	[DinozStatusId.CHUTES]: hidden('chutes'),
	[DinozStatusId.JVBZ]: hidden('jvbz'),
	[DinozStatusId.QWOOD]: hidden('qwood'),
	[DinozStatusId.QWHY]: hidden('qwhy'),
	[DinozStatusId.QTAME]: hidden('qtame'),
	[DinozStatusId.DIAN]: hidden('dian'),
	[DinozStatusId.GRDMIS]: hidden('grdmis'),
	[DinozStatusId.HUMISS]: hidden('humiss'),
	[DinozStatusId.RASCAPHANDRE_DECOY]: visible('rasca'),
	[DinozStatusId.FIRE_CHARM]: visible('fcharm'),
	[DinozStatusId.WATER_CHARM]: visible('wcharm'),
	[DinozStatusId.FLIPPERS]: visible('palmes'),
	[DinozStatusId.OLD_STONE]: visible('astone'),
	[DinozStatusId.ASHPOUK_TOTEM]: visible('totem'),
	[DinozStatusId.TOURNA]: hidden('tourna'),
	[DinozStatusId.VMEM]: hidden('vmem'),
	[DinozStatusId.VENERABLE]: visible('vkill'),
	[DinozStatusId.FFLAG]: hidden('fflag'),
	[DinozStatusId.MEMBERSHIP_CARD]: visible('ccard'),
	[DinozStatusId.SHFLAG]: hidden('shflag'),
	[DinozStatusId.STRATEGY_IN_130_LESSONS]: visible('amulst'),
	[DinozStatusId.BRONZE_MEDAL_FORCEBRUT]: visible('medal1'),
	[DinozStatusId.SILVER_MEDAL_FORCEBRUT]: visible('medal2'),
	[DinozStatusId.GOLD_MEDAL_FORCEBRUT]: visible('medal3'),
	[DinozStatusId.DIAMOND_MEDAL_FORCEBRUT]: visible('medal4'),
	[DinozStatusId.FLOWERING_BRANCH]: visible('gshop'),
	[DinozStatusId.BACKPACK]: visible('bckpck'),
	[DinozStatusId.REINCARNATION]: visible('reinca'),
	[DinozStatusId.SPECIAL_REINCARNATION]: visible('reincas'),
	[DinozStatusId.RENAISSANCE]: visible('renais'),
	[DinozStatusId.FSPELE]: hidden('fspele'),
	[DinozStatusId.BRONZE_CUP]: visible('cup1'),
	[DinozStatusId.SILVER_CUP]: visible('cup2'),
	[DinozStatusId.GOLD_CUP]: visible('cup3'),
	[DinozStatusId.DIAMOND_CUP]: visible('cup4'),
	[DinozStatusId.SYLVENOIRE_KEY]: visible('sylkey'),
	[DinozStatusId.DARK_ORB]: visible('morsso'),
	[DinozStatusId.BROKEN_LIMIT_1]: visible('lvlup1'),
	[DinozStatusId.BROKEN_LIMIT_2]: visible('lvlup2'),
	[DinozStatusId.BROKEN_LIMIT_3]: visible('lvlup3'),
	[DinozStatusId.ETHER_DROP]: visible('newski'),
	[DinozStatusId.CORAIL]: visible('corail'),
	[DinozStatusId.ICE_PIECE]: visible('ice'),
	[DinozStatusId.ANTI_SEDH_POTION]: visible('potion'),
	[DinozStatusId.SKULLY_MEMORY]: visible('skull'),
	[DinozStatusId.DINOPLAZA]: hidden('plaza'),
	[DinozStatusId.GOLD_MEDAL_BEAUTY]: visible('conts1'),
	[DinozStatusId.SILVER_MEDAL_BEAUTY]: visible('conts2'),
	[DinozStatusId.BRONZE_MEDAL_BEAUTY]: visible('conts3'),
	[DinozStatusId.CURSED]: visible('maudit'),
	[DinozStatusId.DEMON]: visible('demon'),
	[DinozStatusId.MONISL]: hidden('monisl'),
	[DinozStatusId.CUSCOUZ_MALEDICTION]: visible('cuzmal'),
	[DinozStatusId.CATCHING_GLOVE]: visible('mcapt'),
	[DinozStatusId.JOVEBOZE]: hidden('joze'),
	[DinozStatusId.SPHERE]: hidden('sphere'),
	[DinozStatusId.FRETURN]: hidden('freturn', false),
	[DinozStatusId.MAGNETITE_RANGER_SEEN]: hidden('rodtmp', false)
};

export const DINOZ_STATUSES: readonly DinozStatusInfo[] = Object.entries(DINOZ_STATUS_DEFINITIONS).map(
	([id, definition]) => ({
		id: Number(id) as DinozStatusId,
		...definition
	})
);

const statusesById = new Map<number, DinozStatusInfo>(DINOZ_STATUSES.map(status => [status.id, status]));
const statusesByKey = new Map<string, DinozStatusInfo>(DINOZ_STATUSES.map(status => [status.key, status]));

export function getDinozStatus(identifier: number | string): DinozStatusInfo | undefined {
	if (typeof identifier === 'number') {
		return statusesById.get(identifier);
	}

	return /^\d+$/.test(identifier) ? statusesById.get(Number(identifier)) : statusesByKey.get(identifier);
}
