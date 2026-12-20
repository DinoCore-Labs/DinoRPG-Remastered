import { dialogDefinitions } from '@dinorpg/core/models/dialogs/data/index.js';
import type { DialogDefinition } from '@dinorpg/core/models/dialogs/dialog.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import type { Prisma } from '../../../../prisma/index.js';
import { assertClinicMissionAccess } from './clinicMission.access.js';

type MissionTransaction = Prisma.TransactionClient;

export async function assertOwnedDinoz(tx: MissionTransaction, userId: string, dinozId: number) {
	const dinoz = await tx.dinoz.findUnique({
		where: { id: dinozId },
		select: {
			id: true,
			userId: true,
			level: true,
			placeId: true,
			status: {
				select: {
					statusId: true
				}
			}
		}
	});
	if (!dinoz) {
		throw new ExpectedError(`Unknown dinoz "${dinozId}"`);
	}
	if (dinoz.userId !== userId) {
		throw new ExpectedError(`You are not allowed to access dinoz "${dinozId}"`);
	}
	return dinoz;
}

// Les groupes sont proposés par les phases « missions » des dialogues des PNJ.
function indexMissionPlaces(dialogs: readonly DialogDefinition[]) {
	const places = new Map<string, Set<number>>();
	for (const dialog of dialogs) {
		if (dialog.inject?.length) continue;
		for (const phase of Object.values(dialog.phases)) {
			for (const action of phase.special ?? []) {
				if (action.type !== 'missions') continue;
				const allowed = places.get(action.group) ?? new Set<number>();
				allowed.add(dialog.place);
				places.set(action.group, allowed);
			}
		}
	}
	return places;
}

const missionPlaces = indexMissionPlaces(dialogDefinitions);

export async function assertMissionNpcAccess(
	tx: MissionTransaction,
	params: { userId: string; dinozId: number },
	group: string,
	placeId: number
) {
	if (!missionPlaces.get(group)?.has(placeId)) {
		throw new ExpectedError('dialogNotAvailable', { statusCode: 403 });
	}
	if (group === 'infirmiere') {
		await assertClinicMissionAccess(tx, params);
	}
}
