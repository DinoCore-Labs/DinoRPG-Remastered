import { describe, expect, it } from 'vitest';

import { DINOZ_STATUSES, getDinozStatus } from '../../src/models/dinoz/statusDefinition.js';
import { dinozStatusIdByKey, dinozStatusKeyById } from '../../src/models/dinoz/statusKeyMap.js';
import { DinozStatusId } from '../../src/models/dinoz/statusList.js';

describe('Dinoz status definitions', () => {
	it('defines every enum member exactly once', () => {
		const ids = Object.values(DinozStatusId).filter((value): value is DinozStatusId => typeof value === 'number');
		expect(DINOZ_STATUSES.map(status => status.id).sort((a, b) => a - b)).toEqual(ids.sort((a, b) => a - b));
		expect(new Set(DINOZ_STATUSES.map(status => status.key)).size).toBe(ids.length);
	});

	it('preserves bidirectional status lookups', () => {
		for (const status of DINOZ_STATUSES) {
			expect(getDinozStatus(status.id)).toEqual(status);
			expect(getDinozStatus(String(status.id))).toEqual(status);
			expect(getDinozStatus(status.key)).toEqual(status);
			expect(dinozStatusIdByKey[status.key]).toBe(status.id);
			expect(dinozStatusKeyById[status.id]).toBe(status.key);
		}
	});

	it('handles unknown identifiers', () => {
		expect(getDinozStatus(99999)).toBeUndefined();
		expect(getDinozStatus('unknown')).toBeUndefined();
		expect(getDinozStatus('__proto__')).toBeUndefined();
		expect(dinozStatusIdByKey['toString']).toBeUndefined();
	});

	it('provides icons only for displayed statuses', () => {
		for (const status of DINOZ_STATUSES) {
			expect(Boolean(status.icon)).toBe(status.displayed);
		}
	});

	it('keeps the original broken shovel key but resolves the correct asset', () => {
		expect(getDinozStatus(DinozStatusId.BROKEN_ENHANCED_SHOVEL)).toMatchObject({
			key: 'brkpe2',
			icon: 'fx_brkpel2'
		});
	});

	it('keeps technical scenario statuses outside the admin selector', () => {
		for (const id of [DinozStatusId.FRETURN, DinozStatusId.MAGNETITE_RANGER_SEEN]) {
			expect(getDinozStatus(id)).toMatchObject({ displayed: false, adminEditable: false, icon: null });
		}
	});
});
