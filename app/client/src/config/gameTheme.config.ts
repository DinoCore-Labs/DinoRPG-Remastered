import { GameTheme } from '@dinorpg/core/models/game/gameEvents.js';

import bgSky from '../assets/background/bg_ciel.webp';
import dinozBg from '../assets/background/dinoz_bg_cut.webp';
import aprilFoolsBgHeader from '../assets/background/events/april-fools/full_bg_fish.webp';
import aprilFoolsBgCore from '../assets/background/events/april-fools/full_core_bg_fish.webp';
import aprilFoolsBgFooter from '../assets/background/events/april-fools/full_footer_fish.webp';
import bastilleDayBgHeader from '../assets/background/events/bastille-day/full_bg_bastille_day.webp';
import bgSky4 from '../assets/background/events/birthday/bg_nuit.webp';
import birthdayBgHeader from '../assets/background/events/birthday/full_bg_birthday.webp';
import bgSky2 from '../assets/background/events/christmas/bg_ciel.webp';
import dinozBgNoel from '../assets/background/events/christmas/dinoz_bg_noel.webp';
import christmasBgHeader from '../assets/background/events/christmas/full_bg_noel.webp';
import easterBgHeader from '../assets/background/events/easter/full_bg_easter.webp';
import halloweenBgHeader from '../assets/background/events/halloween/full_bg_halloween.webp';
import bgSky5 from '../assets/background/events/st-patrick/bg_ciel_stpatrick.webp';
import stPatrickBgHeader from '../assets/background/events/st-patrick/full_bg_stpatrick.webp';
import bgSky3 from '../assets/background/events/valentine/bg_ciel_rose.webp';
import valentineBgHeader from '../assets/background/events/valentine/full_bg_valentine.webp';
import bgHeader from '../assets/background/full_bg.webp';
import bgCore from '../assets/background/full_core_bg.webp';
import bgFooter from '../assets/background/full_footer.webp';

export const DEFAULT_GAME_THEME = {
	sky: bgSky,
	header: bgHeader,
	core: bgCore,
	footer: bgFooter,
	dinoz: dinozBg
};

export const GAME_THEMES: Partial<Record<GameTheme, typeof DEFAULT_GAME_THEME>> = {
	[GameTheme.DEFAULT]: DEFAULT_GAME_THEME,
	[GameTheme.APRIL_FOOLS]: {
		sky: bgSky,
		header: aprilFoolsBgHeader,
		core: aprilFoolsBgCore,
		footer: aprilFoolsBgFooter,
		dinoz: dinozBg
	},
	[GameTheme.BIRTHDAY]: {
		sky: bgSky4,
		header: birthdayBgHeader,
		core: bgCore,
		footer: bgFooter,
		dinoz: dinozBg
	},
	[GameTheme.CHRISTMAS]: {
		sky: bgSky2,
		header: christmasBgHeader,
		core: bgCore,
		footer: bgFooter,
		dinoz: dinozBgNoel
	},
	[GameTheme.BASTILLE_DAY]: {
		sky: bgSky,
		header: bastilleDayBgHeader,
		core: bgCore,
		footer: bgFooter,
		dinoz: dinozBg
	},
	[GameTheme.EASTER]: {
		sky: bgSky,
		header: easterBgHeader,
		core: bgCore,
		footer: bgFooter,
		dinoz: dinozBg
	},
	[GameTheme.VALENTINE]: {
		sky: bgSky3,
		header: valentineBgHeader,
		core: bgCore,
		footer: bgFooter,
		dinoz: dinozBg
	},
	[GameTheme.HALLOWEEN]: {
		sky: bgSky,
		header: halloweenBgHeader,
		core: bgCore,
		footer: bgFooter,
		dinoz: dinozBg
	},
	[GameTheme.ST_PATRICK]: {
		sky: bgSky5,
		header: stPatrickBgHeader,
		core: bgCore,
		footer: bgFooter,
		dinoz: dinozBg
	}
};

export function getGameTheme(theme: GameTheme) {
	return GAME_THEMES[theme] ?? DEFAULT_GAME_THEME;
}
