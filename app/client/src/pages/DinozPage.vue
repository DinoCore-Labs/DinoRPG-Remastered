<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/pages/DinozPage.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors from 2026-02-09 through 2026-07-30.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<!-- STEP_27_EXIT_ON_DINOZ: visible only on the destination Dinoz page. -->
	<MtDungeonMessageBox
		v-if="dungeonExitMessage"
		variant="notice"
		placement="screen"
		dimmed
		dismiss-on-backdrop
		:text="dungeonExitMessage"
		:confirm-label="'Continuer'"
		@confirm="dismissDungeonExitMessage"
		@close="dismissDungeonExitMessage"
	/>
	<template v-if="nameChoosen === false">
		<DinozName :dinozData="dinozData" @setNameChoosen="setNameChoosen" />
	</template>
	<Suspense
		><DinozDisplay
			v-if="nameChoosen === true"
			v-show="isReady"
			:dinozData="dinozData"
			:key="dinozData.display" /><template #fallback> <Loading /> </template
	></Suspense>
	<!-- STEP_20O_MT_DUNGEON: entry action now lives in DinozActions -->
	<div class="dinozPanels" v-if="nameChoosen === true">
		<DinozActions v-show="isReady" :dinoz="dinozData" :refreshDinoz="refreshDinoz" />
		<TabPanels v-if="isReady" :key="dinozData.id" :dinozData="dinozData" />
		<div class="mobile-only mobile-dinoz-details" v-if="isReady && isMobileDetailsDown">
			<DinozStatus :dinozStatus="dinozData.status" />
			<DinozElements :dinozData="dinozData" />
		</div>
		<div class="footer" />
	</div>
</template>

<script lang="ts">
import { defineAsyncComponent, defineComponent } from 'vue';
import eventBus from '../events';
import { errorHandler } from '../utils/errorHandler';
import { DinozService } from '../services/dinoz.service';
import { dinozStore } from '../store/dinozStore';
import { userStore } from '../store/userStore';
import type { DinozFiche } from '@dinorpg/core/models/dinoz/dinozFiche.js';
import { Action } from '@dinorpg/core/models/dinoz/dinozActions.js'; // STEP_20P_ORIGINAL_MT_ACTIONS
import DinozName from '../components/dinoz/DinozName.vue';
import DinozActions from '../components/dinoz/DinozActions.vue';
import TabPanels from '../components/common/TabPanels.vue';
import MtDungeonMessageBox from '../components/dungeon/MtDungeonMessageBox.vue';
import { hasSeenMtDungeonExit, markMtDungeonExitSeen } from '../components/dungeon/mtDungeonEntrySeen.js';
import DinozElements from '../components/dinoz/DinozElements.vue';
import DinozStatus from '../components/dinoz/DinozStatus.vue';
import { localStore } from '../store/localStore.js';

function isRenderableDinozFiche(dinoz: DinozFiche | undefined): dinoz is DinozFiche {
	return !!dinoz && !!dinoz.race && Array.isArray(dinoz.borderPlace) && Array.isArray(dinoz.followers);
}

export default defineComponent({
	name: 'DinozPage',
	data() {
		return {
			dinozStore: dinozStore(),
			userStore: userStore(),
			nameChoosen: undefined as boolean | undefined,
			dinozData: {} as DinozFiche,
			isReady: false as boolean,
			dungeonExitMessage: null as string | null,
			dungeonExitDungeonId: null as string | null
		};
	},
	computed: {
		isMobileDetailsDown(): boolean {
			return localStore().getMoveDinozDetailsDownMobile;
		}
	},
	components: {
		DinozName,
		DinozActions,
		TabPanels,
		MtDungeonMessageBox,
		DinozElements,
		DinozStatus,
		DinozDisplay: defineAsyncComponent(() => import('../components/dinoz/DinozDisplay.vue'))
	},
	methods: {
		getBarSize(value: number, maxValue: number): string {
			const width: number = Math.round((value / maxValue) * 98);
			return `width : ${width}px ; height : 11px`;
		},
		// Set dinoz name and display dinoz page
		setNameChoosen(newName: string): void {
			this.nameChoosen = true;
			this.dinozData.name = newName;
		},
		dismissDungeonExitMessage(): void {
			if (this.dungeonExitDungeonId) {
				markMtDungeonExitSeen(this.dungeonExitDungeonId, this.userStore.id);
			}
			this.dungeonExitMessage = null;
			this.dungeonExitDungeonId = null;
		},
		async getFiche(options: { silent?: boolean; keepReady?: boolean } = {}): Promise<void> {
			const dinozId = parseInt(this.$route.params.id as string);
			if (!options.keepReady) {
				this.isReady = false;
			}
			const dinozData = await DinozService.getDinozFiche(dinozId, {
				silent: options.silent ?? false
			});
			// Outside-world movement is disabled for an active dungeon run.
			if (dinozData.actions.some(action => action.name === Action.DUNGEON)) dinozData.borderPlace = [];
			this.dinozData = dinozData;
			this.dinozStore.setDinoz(dinozData);
			await Promise.all(
				dinozData.followers.map(async follower => {
					const followerToUpdate = await DinozService.getDinozFiche(follower.id, {
						silent: true
					});
					this.dinozStore.setDinoz(followerToUpdate);
				})
			);
			const currentList = this.dinozStore.getDinozList as DinozFiche[];
			for (const dinoz of currentList) {
				if (dinoz.leaderId === dinozId && !dinozData.followers.some(follower => follower.id === dinoz.id)) {
					this.dinozStore.setDinoz({
						...dinoz,
						leaderId: null
					});
				}
			}
			this.dinozStore.setCurrentDinozId(dinozId);
			this.nameChoosen = dinozData.name !== '?';
			this.isReady = true;
		},
		async refreshDinoz() {
			try {
				await this.getFiche({
					silent: true,
					keepReady: true
				});
			} catch (err) {
				errorHandler.handle(err, this.$toast);
			}
		},
		async loadDinozPage(dinozId: number): Promise<void> {
			const cachedDinoz = this.dinozStore.getDinoz(dinozId);
			if (isRenderableDinozFiche(cachedDinoz)) {
				this.dinozData = cachedDinoz;
				this.nameChoosen = cachedDinoz.name !== '?';
				this.isReady = true;
				await this.getFiche({
					silent: true,
					keepReady: true
				});
				return;
			}
			await this.getFiche({
				silent: false,
				keepReady: false
			});
			this.nameChoosen = this.dinozData.name !== '?';
		}
	},
	// Get dinoz data
	async mounted(): Promise<void> {
		// Read once from the new navigation entry; do not show it after refresh/back.
		const exitText = window.history.state?.mtDungeonExitMessage;
		const exitDungeonId = window.history.state?.mtDungeonExitDungeonId;
		if (typeof exitText === 'string' && exitText.trim()) {
			const normalizedDungeonId = typeof exitDungeonId === 'string' ? exitDungeonId : null;
			if (!normalizedDungeonId || !hasSeenMtDungeonExit(normalizedDungeonId, this.userStore.id)) {
				this.dungeonExitMessage = exitText;
				this.dungeonExitDungeonId = normalizedDungeonId;
			}
			const {
				mtDungeonExitMessage: _consumed,
				mtDungeonExitDungeonId: _consumedId,
				...remainingState
			} = window.history.state ?? {};
			window.history.replaceState(remainingState, '');
		}

		eventBus.on('refreshDinoz', async e => {
			if (e) {
				await this.refreshDinoz();
			}
		});
		eventBus.on('equipItem', items => {
			this.dinozData.items = items.map(i => i.itemId);
			eventBus.emit('refreshDinozStats', true);
		});
		const dinozId = parseInt(this.$route.params.id as string);
		try {
			await this.loadDinozPage(dinozId);
		} catch (err) {
			errorHandler.handle(err, this.$toast);
		}
		this.nameChoosen = this.dinozData.name !== '?';
	},
	unmounted() {
		eventBus.off('equipItem');
		eventBus.off('refreshDinoz');
	},
	watch: {
		// Reload page if player go on another dinoz page
		'$route.params.id': async function (to) {
			if (to !== undefined && this.$route.name === 'DinozPage') {
				const dinozId = Number(to);
				try {
					await this.loadDinozPage(dinozId);
				} catch (err) {
					errorHandler.handle(err, this.$toast);
				}
			}
		},
		'dinozData.name': function () {
			this.nameChoosen = this.dinozData.name !== '?';
		}
	}
});
</script>

<style lang="scss" scoped>
.mobile-only {
	display: none;
}
.dinozPanels {
	display: flex;
	flex-wrap: wrap;
	width: fit-content;
	align-self: center;
	.footer {
		height: 24px;
		width: 100%;
		background-image: url('../assets/background/dinoz_footer.webp');
	}
}
.dinoz {
	display: grid;
	padding-top: 15px;
	height: 250px;
	grid-template-columns: [first] 180px [line1] 225px [line2] 100px [end];
	grid-template-rows: [first] 40px [row1] 40px [row2] 100px [row3] 40px [row4] 30px [end];
	column-gap: 2px;
	row-gap: 2px;
	grid-template-areas:
		'. . . '
		'dinoz name name '
		'dinoz status equip '
		'vie elements equip ';
}
@media (max-width: 539px) {
	.mobile-only {
		display: flex !important;
		flex-direction: column;
		width: 95%;
		gap: 3px;
	}
	.dinoz {
		grid-template-columns: [first] 2.5% [line1] 26% [line2] 8% [line3] 13% [line3] 1%[line4] 13% [line5] 8% [line6] 26% [line7] 2.5% [end];
		grid-template-rows: [first] 40px [row2] 120px [row3] 20px [row4] 30px [row5] auto [row6] 3px [row7] auto [end];
		column-gap: 0;
		row-gap: 0;
		width: 100%;
		height: auto;
		grid-template-areas:
			'. . name name name name name . .'
			'. dinoz dinoz dinoz dinoz dinoz equip equip .'
			'. vie vie vie vie vie equip equip .'
			'. vie vie vie vie vie . . .'
			'. elements elements elements elements elements elements elements .'
			'. . . . . . . . .'
			'. status status status status status status status .';
		margin-bottom: 5px;

		&.compact-mobile {
			grid-template-rows: [first] 40px [row2] 120px [row3] 20px [row4] 30px [end];
			grid-template-areas:
				'. . name name name name name . .'
				'. dinoz dinoz dinoz dinoz dinoz equip equip .'
				'. vie vie vie vie vie equip equip .'
				'. vie vie vie vie vie . . .';
		}
	}
	.dinozPanels {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 5px;
		width: auto;
		align-self: auto;
	}
}
</style>
