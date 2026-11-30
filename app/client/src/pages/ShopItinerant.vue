<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/pages/ItinerantMerchantPage.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors from 2026-02-28 through 2026-06-03.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<TitleHeader :title="$t('pageTitle.itinerant')" :header="formatContent($t(`shop.item.merchant.name`))" />
	<div class="shop">
		<div class="dz-box shopDesc">
			<h3 class="shopName">
				<img :src="getImgURL('icons', 'info_button')" alt="info_button" />
				{{ $t(`shop.item.merchant.name`) }}
				<img :src="getImgURL('icons', 'info_button')" alt="info_button" />
			</h3>
			<img class="art" :src="getImgURL('shop', 'shop_itinerant')" :alt="formatContent($t(`shop.item.merchant.name`))" />
			<p class="shopText" v-html="formatContent($t(`shop.item.merchant.description`))" />
		</div>
		<div class="list">
			<div v-if="ingredientList.length === 0" class="sundayMessage">
				<p v-html="formatContent($t(`shop.item.merchant.dimanche`))" />
			</div>
			<table v-if="ingredientList.length !== 0">
				<tbody>
					<tr>
						<th class="icon"></th>
						<th class="name">{{ $t('common.ingredients') }}</th>
						<th class="stock">{{ $t('common.stock') }}</th>
						<th class="quantity">{{ $t('common.quantity') }}</th>
					</tr>
					<Tippy
						theme="normal"
						v-for="(ingredient, index) in ingredientList"
						:id="ingredientNameList[ingredient.ingredientId]"
						:key="ingredient.ingredientId"
						:class="{
							full: (ingredient.quantity ?? 0) >= ingredient.maxQuantity,
							even: (index + 1) % 2 == 0,
							clickable: (ingredient.quantity ?? 0) > 0
						}"
						tag="tr"
						@click="toggleIngredient(ingredient)"
					>
						<td class="icon">
							<img
								:src="getImgURL('ingredients', `${ingredientNameList[ingredient.ingredientId]}`)"
								:alt="ingredientNameList[ingredient.ingredientId]"
							/>
						</td>
						<td
							class="name"
							v-html="formatContent($t(`ingredients.name.${ingredientNameList[ingredient.ingredientId]}`))"
						/>
						<td class="stock" v-if="ingredient.quantity !== 0">
							{{ ingredient.quantity }}/{{ ingredient.maxQuantity }}
						</td>
						<td class="stock" v-else>--</td>
						<td class="quantity" @click.stop>
							<DZInput
								type="number"
								min="0"
								step="1"
								:max="ingredient.quantity ?? 0"
								v-model="inputValuesById[ingredient.ingredientId]"
								:aria-invalid="isInvalidQuantity(ingredient)"
								:disabled="isSelling || (ingredient.quantity ?? 0) === 0"
							/>
						</td>
						<template #content>
							<h1 v-html="formatContent($t(`ingredients.name.${ingredientNameList[ingredient.ingredientId]}`))" />
							<p v-html="formatContent($t(`ingredients.description.${ingredientNameList[ingredient.ingredientId]}`))" />
							<p>
								{{ ingredient.price }}
								<img :src="getImgURL('icons', 'small_gold')" alt="gold" />
							</p>
						</template>
					</Tippy>
				</tbody>
			</table>
		</div>
		<div v-if="ingredientList.length !== 0" class="sell">
			<DZButton :disabled="isSelling || !hasIngredientsInStock" @click="toggleSelectAll()">
				{{ isAllSelected ? $t('common.deselectAll') : $t('common.selectAll') }}
			</DZButton>
			<DZButton :disabled="!canSell" @click="sellIngredientPopinConfirmChoice()">
				<span
					v-html="
						formatContent(
							totalSell > 0
								? $t('shop.item.sell', {
										sell: totalSell,
										gold: totalSell
									})
								: $t('common.sell')
						)
					"
				/>
			</DZButton>
			<p v-if="hasInvalidQuantities" class="sellError" role="alert">
				{{ $t('toast.wrongQuantity') }}
			</p>
		</div>
	</div>
</template>

<script lang="ts" scoped>
import type { IngredientFiche } from '@dinorpg/core/models/ingredients/ingredientFiche.js';
import { ingredientNameList } from '@dinorpg/core/models/ingredients/ingredientNameList.js';
import { defineComponent } from 'vue';
import TitleHeader from '../components/utils/TitleHeader.vue';
import { itinerantShopNameList } from '../constants/shop.js';
import { ShopService } from '../services/shop.service.js';
import { dinozStore } from '../store/dinozStore.js';
import { userStore } from '../store/userStore.js';
import { formatText } from '../utils/formatText.js';
import { errorHandler } from '../utils/errorHandler.js';
import DZInput from '../components/utils/DZInput.vue';
import DZButton from '../components/utils/DZButton.vue';

export default defineComponent({
	name: 'ShopItinerant',
	components: {
		TitleHeader,
		DZInput,
		DZButton
	},
	data() {
		return {
			dinozStore: dinozStore(),
			playerStore: userStore(),
			itinerantShopNameList: itinerantShopNameList,
			ingredientNameList: ingredientNameList,
			ingredientList: [] as Array<IngredientFiche>,
			inputValuesById: {} as Record<number, number | string | null>,
			itinerantId: undefined as number | undefined,
			isSelling: false
		};
	},
	methods: {
		isInvalidQuantity(ingredient: IngredientFiche): boolean {
			const quantity = this.inputValuesById[ingredient.ingredientId] ?? 0;
			const stock = ingredient.quantity ?? 0;
			return typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > stock;
		},
		async sellIngredientPopinConfirmChoice(): Promise<void> {
			if (!this.canSell) return;
			this.isSelling = true;
			try {
				const res = await this.$confirm({
					message: this.$t('popup.confirm'),
					header: this.$t('popup.attention'),
					acceptLabel: this.$t('popup.accept'),
					rejectLabel: this.$t('popup.reject'),
					icon: 'pi pi-trash'
				});
				if (!res) return;
				const currentDinozId = this.dinozStore.currentDinozId;
				if (typeof currentDinozId !== 'number') {
					this.$toast.open({
						message: this.$t('toast.missingData'),
						type: 'error'
					});
					return;
				}
				// Validate the entire selection again after confirmation.
				if (this.hasInvalidQuantities) {
					this.$toast.open({
						message: this.$t('toast.wrongQuantity'),
						type: 'error'
					});
					return;
				}
				const sellingItems = this.sellingItems;
				if (sellingItems.length === 0) {
					this.$toast.open({
						message: this.$t('toast.needIngredientToSell'),
						type: 'error'
					});
					return;
				}
				const result = await ShopService.sellIngredient(currentDinozId, sellingItems);
				this.playerStore.setGold(result.gold);
				// Use the amount actually credited by the server.
				this.$toast.open({
					message: formatText(
						this.$t('toast.ingredientSold', {
							value: result.soldGold
						})
					),
					type: 'info'
				});
				// Update the local inventory immediately.
				for (const sold of sellingItems) {
					const ingredient = this.ingredientList.find(ing => ing.ingredientId === sold.itemId);

					if (ingredient) {
						ingredient.quantity = Math.max(0, (ingredient.quantity ?? 0) - sold.quantity);
					}
				}
				this.inputValuesById = Object.fromEntries(this.ingredientList.map(i => [i.ingredientId, 0]));
				// Synchronize with the server inventory.
				this.ingredientList = await ShopService.getIngredientsFromIngredientsShop(currentDinozId);
				this.inputValuesById = Object.fromEntries(this.ingredientList.map(i => [i.ingredientId, 0]));
			} catch (err) {
				errorHandler.handle(err, this.$toast);
			} finally {
				this.isSelling = false;
			}
		},
		toggleIngredient(ingredient: IngredientFiche): void {
			if (this.isSelling) return;
			const stock = ingredient.quantity ?? 0;
			if (stock <= 0) return;
			const current = this.inputValuesById[ingredient.ingredientId] ?? 0;
			this.inputValuesById[ingredient.ingredientId] = current === stock ? 0 : stock;
		},
		toggleSelectAll(): void {
			if (this.isSelling) return;
			const deselect = this.isAllSelected;
			for (const ingredient of this.ingredientList) {
				this.inputValuesById[ingredient.ingredientId] = deselect ? 0 : (ingredient.quantity ?? 0);
			}
		}
	},
	computed: {
		hasInvalidQuantities(): boolean {
			return this.ingredientList.some(ingredient => this.isInvalidQuantity(ingredient));
		},
		sellingItems(): Array<{ itemId: number; quantity: number }> {
			// Reject the entire selection if one quantity is invalid.
			if (this.hasInvalidQuantities) return [];

			return this.ingredientList
				.map(ingredient => ({
					itemId: ingredient.ingredientId,
					quantity: Number(this.inputValuesById[ingredient.ingredientId] ?? 0)
				}))
				.filter(ingredient => ingredient.quantity > 0);
		},
		totalSell(): number {
			if (this.hasInvalidQuantities) return 0;

			return this.ingredientList.reduce((sum, ingredient) => {
				const quantity = Number(this.inputValuesById[ingredient.ingredientId] ?? 0);

				return sum + ingredient.price * quantity;
			}, 0);
		},
		canSell(): boolean {
			return !this.isSelling && !this.hasInvalidQuantities && this.sellingItems.length > 0 && this.totalSell > 0;
		},
		hasIngredientsInStock(): boolean {
			return this.availableIngredients.length > 0;
		},
		availableIngredients(): IngredientFiche[] {
			return this.ingredientList.filter(ingredient => (ingredient.quantity ?? 0) > 0);
		},
		isAllSelected(): boolean {
			if (this.availableIngredients.length === 0) return false;

			return this.availableIngredients.every(
				ingredient => this.inputValuesById[ingredient.ingredientId] === (ingredient.quantity ?? 0)
			);
		}
	},
	async mounted(): Promise<void> {
		this.itinerantId = parseInt(this.$route.params.itinerantId as string);
		try {
			const currentDinozId = this.dinozStore.currentDinozId;
			if (typeof currentDinozId !== 'number') {
				this.$toast.open({
					message: this.$t(`toast.missingData`),
					type: 'error'
				});
				return;
			}
			this.ingredientList = await ShopService.getIngredientsFromIngredientsShop(currentDinozId);
			this.inputValuesById = Object.fromEntries(this.ingredientList.map(i => [i.ingredientId, 0]));
		} catch (err) {
			errorHandler.handle(err, this.$toast);
			return;
		}
	}
});
</script>

<style lang="scss" scoped>
.shop {
	display: flex;
	align-self: center;
	flex-direction: column;
	align-items: center;
	gap: 15px;
	.shopDesc {
		font-style: italic;
		color: #ffee92;
		font-size: 10pt;
		display: grid;
		grid-template-rows: 17px auto;
		grid-template-columns: 180px auto;
		grid-template-areas: 'top top ' 'left center';
		min-height: 160px;
		max-width: 95%;
		padding-right: 10px;
		padding-bottom: 10px;
		.art {
			grid-area: left;
			justify-self: center;
			margin-top: 15px;
		}
		.shopText {
			grid-area: center;
			margin: 0px;
			justify-self: center;
			margin-top: 15px;
		}
		.shopName {
			grid-area: top;
			justify-self: stretch;
			align-self: center;
			justify-content: space-evenly;
		}
	}
	.list {
		max-width: 95%;
		justify-self: center;
		align-self: center;
		.sundayMessage {
			margin: 20px auto;
			width: 80%;
			padding: 10px;
			border: 4px solid #9a4029;
			border-radius: 5px;
			text-align: center;
			color: #9a4029;
		}
		table {
			background-color: #ecbd84;
			border-collapse: separate;
			border-spacing: 1px;
			tr {
				display: table-row;
				cursor: help;
				&.clickable {
					cursor: pointer;
				}
				th {
					font-size: 8pt;
					text-shadow: 1px 1px 0px #356847;
					height: 42px;
					vertical-align: bottom;
					color: #fffdba;
					text-transform: uppercase;
					font-weight: bold;
					letter-spacing: 1pt;
					text-align: left;
					white-space: nowrap;
					border: 1px solid #356847;
					background-color: #c64e36;
					background-image: url('../assets/background/table_header.webp');
					background-position: left bottom;
					&.icon {
						width: 32px;
					}
					&.name {
						padding-left: 4px;
						padding-right: 4px;
						padding-bottom: 8px;
						max-width: 120px;
					}
					&.stock {
						padding-left: 4px;
						padding-right: 4px;
						padding-bottom: 8px;
						max-width: 15px;
					}
					&.quantity {
						padding-left: 4px;
						padding-bottom: 8px;
						padding-right: 4px;
						max-width: 50px;
					}
				}
				td {
					font-size: 16px;
					font-family: 'Trebuchet MS', Arial, sans-serif;
					color: #710;
					background-color: #f3ca92;
					border: 1px solid #c88f44;
					background-image: url('../assets/background/table_cell.webp');
					background-position: -10px 0px;
					&.name {
						padding: 1px 5px;
						width: 330px;
					}
					&.stock {
						padding: 1px 5px;
						width: 52px;
					}
					&.quantity {
						padding: 1px 12px;
						width: 40px;
						cursor: default;
						.input {
							width: 40px;
						}
					}
				}
				&.full td {
					background-image: url('../assets/background/table_cell_hover.webp') !important;
					background-position: -10px 0px;
					color: #fffdba;
				}
				&.even td {
					background-image: url('../assets/background/table_cell_even.webp');
					background-position: -10px 0px;
				}
			}
		}
	}
	.sell {
		display: flex;
		justify-content: center;
		margin-top: 20px;
		gap: 10px;
		flex-wrap: wrap;
	}
	.sellError {
		flex-basis: 100%;
		margin: 0;
		text-align: center;
		color: #9a4029;
		font-weight: bold;
		font-size: 10pt;
	}
	:deep(input[aria-invalid='true']) {
		outline: 2px solid #b3261e;
		outline-offset: 1px;
		color: #fff;
	}
}
</style>
