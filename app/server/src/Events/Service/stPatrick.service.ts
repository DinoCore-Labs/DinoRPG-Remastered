import { stPatrickDialogs, stPatrickVisits } from '@dinorpg/core/models/dialogs/data/stPatrick.dialog.js';
import { GameEvent } from '@dinorpg/core/models/game/gameEvents.js';

import gameConfig from '../../config/game.config.js';
import { getCalendarDate, getGameEventDateRange } from '../../GameEvent/Service/gameEvent.service.js';

export function getStPatrickVisit(now: Date) {
	const event = gameConfig.events.find(config => config.event === GameEvent.ST_PATRICK);

	const range = event && getGameEventDateRange(event, now);

	if (!range) {
		return null;
	}

	const today = getCalendarDate(now, gameConfig.general.gameTimeZone);

	const date = ({ year, month, day }: typeof today) => Date.UTC(year, month - 1, day);

	const index = (date(today) - date(range.start)) / 86400000;

	const visit = stPatrickVisits[index];

	if (!visit || date(today) > date(range.end)) {
		return null;
	}

	return {
		visit,
		day: index + 1,
		dialogId: stPatrickDialogs[index].id,

		tracking: {
			eventId: `${GameEvent.ST_PATRICK}_${index + 1}`,
			edition: range.start.year
		}
	};
}
