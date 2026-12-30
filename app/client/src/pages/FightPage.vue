<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/pages/Fight.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors from 2026-02-09 through 2026-05-09.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<TitleHeader :title="$t('pageTitle.fight')" :header="$t(`fight.pageName`)" />
	<div v-if="loaded" class="content">
		<Suspense v-if="fightTransformed && (!localStore.getSkipFightAnimation || showFightAnimation)">
			<FightAnimation :fight="fightTransformed" @animationEnded="onFightEnd" />
			<template #fallback>
				<Loading />
			</template>
		</Suspense>
		<FightBounce
			v-if="fight && (fightEnded || localStore.getSkipFightAnimation)"
			:fight="fight"
			:dinozId="dinozId"
			:can-show-animation="localStore.getSkipFightAnimation && !showFightAnimation"
			@show-animation="showFight"
		/>
	</div>
</template>

<script lang="ts">
import type { FighterRecap, FightResult } from '@dinorpg/core/models/fight/fightResult.js';
import type { FightStep } from '@dinorpg/core/models/fight/fightStep.js';
import type { preFightLoader } from '@dinorpg/core/models/fight/transpiler.js';
import { itemList } from '@dinorpg/core/models/items/itemList.js';
import { resolveFightingPlace, transpileFight } from '../fight/transpileFight.js';
import { defineAsyncComponent, defineComponent, type PropType, toRaw } from 'vue';
import TitleHeader from '../components/utils/TitleHeader.vue';
import { formatText } from '../utils/formatText.js';
import FightBounce from '../components/fight/FightBounce.vue';
import { dinozStore } from '../store/dinozStore.js';
import { sessionStore } from '../store/sessionStore.js';
import { userStore } from '../store/userStore.js';
import { Fight } from '@eternaltwin/dinorpg_animations';
import { localStore } from '../store/localStore.js';
import eventBus from '../events/index.js';
import { refreshWallet } from '../utils/refreshGold.js';

export default defineComponent({
	name: 'FightPage',
	computed: {
		itemList() {
			return itemList;
		}
	},
	components: {
		FightBounce,
		TitleHeader,
		FightAnimation: defineAsyncComponent(() => import('../components/fight/FightAnimation.vue'))
	},
	data() {
		return {
			uStore: userStore(),
			dinozStore: dinozStore(),
			sessionStore: sessionStore(),
			localStore: localStore(),
			fight: null as FightResult | null,
			dinozId: Number(this.$route.params.dinozId as string),
			lang: (localStore().getLanguage ?? 'fr').toLowerCase(),
			fightEnded: false,
			fightTransformed: null as preFightLoader | null,
			loadedFight: null as Fight | null,
			loaded: false,
			moneyGiven: false,
			showFightAnimation: false
		};
	},
	props: {
		display: { type: Object as PropType<FightResult>, required: false }
	},
	methods: {
		onFightEnd() {
			this.fightEnded = true;
		},
		showFight(): void {
			this.showFightAnimation = true;
		}
	},
	created(): void {
		const returnDinozId = (this.$route.query.returnTo as string | undefined) ?? this.dinozId;
		const fightResult = this.sessionStore.getFightResult;
		if (!fightResult) {
			this.$toast.open({
				message: this.$t('toast.viewFight'),
				type: 'error'
			});

			this.$router.replace({
				name: 'DinozPage',
				params: { id: returnDinozId }
			});

			return;
		}
		this.fight = fightResult;
		const fightSteps = fightResult.history as FightStep[];
		const fighters = fightResult.fighters as FighterRecap[];
		if (!fightSteps?.length || !fighters?.length) {
			this.$toast.open({
				message: this.$t('toast.viewFight'),
				type: 'error'
			});

			this.$router.replace({
				name: 'DinozPage',
				params: { id: returnDinozId }
			});
			return;
		}
		const nextFight = transpileFight(
			structuredClone(toRaw(fighters)),
			fightSteps,
			this.$t,
			fightResult.result,
			fightResult.startText,
			fightResult.endText,
			fightResult.bothStand
		);
		if (!nextFight?.length) {
			// Server rewards have already been resolved: show the recap if replay fails.
			console.error('[fight] Replay could not be generated', {
				dinozId: this.dinozId,
				scenario: fightResult.scenario,
				fighterCount: fighters.length,
				stepCount: fightSteps.length
			});
			this.fightEnded = true;
			this.loaded = true;
			return;
		}
		const initPlace = resolveFightingPlace(this.fight.place, this.fight.background);
		this.fightTransformed = {
			...initPlace,
			history: nextFight.filter(n => n != undefined),
			lang: this.lang,
			statusReward: this.fight.statusReward
		};
		this.loaded = true;
	},
	unmounted(): void {
		void refreshWallet();
		// Comment this to replay fight with refresh
		this.loaded = false;
		const dinozList = this.dinozStore.getDinozList;
		if (!dinozList) {
			this.$toast.open({
				message: formatText(this.$t(`toast.missingData`)),
				type: 'error'
			});
			return;
		}
		this.dinozStore.setDinozList(
			dinozList.map(dinoz => {
				if (dinoz.id === this.dinozId || dinoz.leaderId === this.dinozId) {
					// Update dinoz HP
					dinoz.life -= this.fight?.hpLost.find(hpLost => hpLost.id === dinoz.id)?.hpLost || 0;
				}
				return dinoz;
			})
		);
		this.sessionStore.setFightResult(undefined);
		eventBus.emit('refreshDinoz', true);
	}
});
</script>

<style lang="scss" scoped>
.content {
	display: flex;
	flex-flow: column;
	align-items: center;
}
</style>
