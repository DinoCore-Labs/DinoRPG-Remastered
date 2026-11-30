import { ItemProbability } from '@dinorpg/core/models/items/boxOpening.js';
import { ItemFiche } from '@dinorpg/core/models/items/itemFiche.js';
import { itemList } from '@dinorpg/core/models/items/itemList.js';
import { boxProbabilities } from '@dinorpg/core/models/items/itemProbability.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';

import weightedRandom from '../fight/weightedRandom.js';

export function boxOpening(box: ItemFiche): ItemProbability {
	const myBox = Object.values(itemList).find(i => i.itemId === box.itemId);
	const myProba = boxProbabilities.find(b => b.boxType === myBox?.name);
	if (!myProba) {
		throw new ExpectedError(`Special item ${box.itemId} is not implemented`);
	}
	return weightedRandom(myProba.items);
}
