import { DINOZ_STATUSES } from './statusDefinition.js';
import type { DinozStatusId } from './statusList.js';

export const dinozStatusIdByKey: Partial<Record<string, DinozStatusId>> = Object.assign(
	Object.create(null),
	Object.fromEntries(DINOZ_STATUSES.map(status => [status.key, status.id]))
);

export const dinozStatusKeyById: Partial<Record<number, string>> = Object.fromEntries(
	DINOZ_STATUSES.map(status => [status.id, status.key])
);
