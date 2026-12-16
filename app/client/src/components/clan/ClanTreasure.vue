<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/components/clans/ClanTreasure.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors on 2026-12-16.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<template v-if="clanId === userStore.getClanId">
		<div class="wrapper">
			<DZDisclaimer round help :content="$t('clan.ingredients.help', { value: treasureValue })" />
			<Tippy v-for="ingredient in treasure" :key="ingredient.name" theme="normal" tag="div" class="container">
				<img :src="getImgURL('ingredients', ingredient.name)" :alt="ingredient.name" />
				<p>x {{ ingredient.quantity }}</p>
				<template #content>
					<h1 v-html="formatContent($t(`ingredients.name.${ingredient.name}`))" />
					<p v-html="formatContent($t(`ingredients.description.${ingredient.name}`))" />
					<h2
						v-html="
							formatContent(
								$t('clan.ingredients.price', {
									price: ingredient.price
								})
							)
						"
					/>
				</template>
			</Tippy>
		</div>
		<ClanIngredientRequests :key="clanId" :clan-id="clanId" :stock="stock" @changed="load" />
	</template>
</template>

<script lang="ts">
import type { IngredientFiche } from '@dinorpg/core/models/ingredients/ingredientFiche.js';
import { ingredientList } from '@dinorpg/core/models/ingredients/ingredientList.js';
import { defineComponent } from 'vue';

import { ClanService } from '../../services/clan.service.js';
import { clanStore } from '../../store/clanStore.js';
import { userStore } from '../../store/userStore.js';
import { beautifulNumber } from '../../utils/beautifulNumber.js';
import { errorHandler } from '../../utils/errorHandler.js';
import DZDisclaimer from '../utils/DZDisclaimer.vue';
import ClanIngredientRequests from './ClanIngredientRequests.vue';

export default defineComponent({
	name: 'ClanTreasure',
	components: {
		DZDisclaimer,
		ClanIngredientRequests
	},
	data() {
		return {
			treasure: [] as Pick<IngredientFiche, 'name' | 'quantity' | 'price'>[],
			stock: [] as {
				ingredientId: number;
				quantity: number;
			}[],
			userStore: userStore(),
			clanStore: clanStore()
		};
	},
	computed: {
		clanId(): number {
			return Number(this.$route.params.id);
		},
		numericTreasureValue(): number {
			return this.treasure.reduce((acc, cur) => acc + cur.price * (cur.quantity ?? 0), 0);
		},
		treasureValue(): string {
			return beautifulNumber(this.numericTreasureValue);
		}
	},
	methods: {
		async load(): Promise<void> {
			const clanId = this.clanId;

			if (!clanId || clanId !== this.userStore.getClanId) {
				return;
			}

			try {
				const treasure = await ClanService.getClanTreasure(clanId);

				if (this.clanId !== clanId) return;

				this.stock = treasure.filter(item => item.quantity > 0);

				this.treasure = this.stock.flatMap(item => {
					const ingredient = ingredientList[item.ingredientId as keyof typeof ingredientList];

					if (!ingredient) return [];

					return [
						{
							name: ingredient.name,
							quantity: item.quantity,
							price: ingredient.price
						}
					];
				});

				const clan = this.clanStore.getClan;

				if (clan?.id === clanId) {
					clan.treasureValue = this.numericTreasureValue;
				}

				const myClan = this.clanStore.getMyclan;

				if (myClan?.id === clanId) {
					myClan.treasureValue = this.numericTreasureValue;
				}
			} catch (error) {
				errorHandler.handle(error, this.$toast);
			}
		}
	},
	watch: {
		clanId() {
			this.treasure = [];
			this.stock = [];
			void this.load();
		}
	},
	async created() {
		await this.load();
	}
});
</script>

<style lang="scss" scoped>
.wrapper {
	display: flex;
	gap: 5px;
	flex-wrap: wrap;
	margin: 10px;
}
.container {
	display: flex;
	gap: 7px;
	align-items: center;
	background-color: #bc683c;
	border-radius: 80% 30px 30px 80%;
	color: white;
	width: 100px;
	padding-right: 10px;

	img {
		object-fit: contain;
		flex-shrink: 0;
	}

	p {
		font-weight: bold;
		font-size: 0.9rem;
		margin: 0;
		white-space: nowrap;

		&:first-letter {
			font-weight: normal;
			font-size: 75%;
			color: #fce3bc;
		}
	}
}
</style>
