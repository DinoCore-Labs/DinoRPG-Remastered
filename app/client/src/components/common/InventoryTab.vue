<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/components/common/InventoryTab.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors from 2026-02-09 through 2026-05-08.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="inventory">
		<p class="wrapperMenu" @click="hidden = !hidden">{{ $t('dinozPage.inventory.sortBy') }}</p>
		<div ref="butt" class="wrapper" :class="hidden ? 'hidden' : 'shown'">
			<div class="label">
				<DZSelect class="sort-select" id="sort" v-model="sortOption" :options="sortOptions" @change="sortItems()" />
			</div>
		</div>
		<table>
			<tbody>
				<tr>
					<th class="name">{{ $t('dinozPage.inventory.itemName') }}</th>
					<th class="qty">{{ $t('common.stock') }}</th>
					<th class="act">{{ $t('common.actions') }}</th>
				</tr>
				<tr v-for="(item, index) in allItemsData" :class="index % 2 === 1 ? 'even' : ''" :key="item.itemId">
					<Tippy class="name" tag="td" theme="normal">
						<img :src="getImgURL('item', `item_${getItemIconName(item.itemId)}`)" :alt="itemNameList[item.itemId]" />
						<p v-html="$t(`items.name.${itemNameList[item.itemId]}`)" />
						<template #content>
							<h1 v-html="formatContent($t(`items.name.${itemNameList[item.itemId]}`))" />
							<h2>{{ $t(`tooltip.item.maxQuantity`) }} {{ item.maxQuantity }}</h2>
							<p v-html="formatContent($t(`items.description.${getItemDescriptionKey(item)}`))" />
						</template>
					</Tippy>
					<td
						class="qty"
						:class="{
							full: isFull(item)
						}"
						v-tippy="{
							content: isFull(item) ? formatContent($t(`dinozPage.inventory.full`)) : '',
							theme: 'small'
						}"
					>
						<div>
							{{ item.quantity }}
						</div>
					</td>
					<td class="act">
						<a
							class="on"
							v-if="item.canBeUsedNow"
							:data-tutorial-item-use="item.name"
							v-tippy="{
								content: formatContent($t('tooltip.item.use')),
								theme: 'small'
							}"
							@click="useItem(item)"
						>
							<img :src="getImgURL('icons', 'small_use')" alt="small_use" />
						</a>
						<a
							class="off"
							v-else
							v-tippy="{
								content: formatContent($t('tooltip.item.useOff')),
								theme: 'small'
							}"
						>
							<img :src="getImgURL('icons', 'small_use_off')" alt="small_use_off" />
						</a>
						<a
							class="on"
							v-if="item.canBeEquipped"
							v-tippy="{
								content: formatContent($t('tooltip.item.equipTitle')),
								theme: 'small'
							}"
							@click="equipItem(item)"
						>
							<img :src="getImgURL('icons', 'small_equip')" alt="small_equip" />
						</a>
						<a
							class="off"
							v-else
							v-tippy="{
								content: formatContent($t('tooltip.item.equipOff')),
								theme: 'small'
							}"
						>
							<img :src="getImgURL('icons', 'small_equip_off')" alt="small_equip_off" />
						</a>
					</td>
				</tr>
			</tbody>
		</table>
		<a class="button" @click="goToItemShop()">{{ $t(`button.shop`) }}</a>
	</div>
</template>

<script lang="ts" scoped>
import { defineComponent } from 'vue';
import type { ItemFiche } from '@dinorpg/core/models/items/itemFiche.js';
import { InventoryService } from '../../services/inventory.service.js';
import { errorHandler } from '../../utils/errorHandler.js';
import eventBus from '../../events/index.js';
import { dinozStore } from '../../store/dinozStore.js';
import { userStore } from '../../store/userStore.js';
import { itemNameList } from '@dinorpg/core/models/items/itemNameList.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import DZSelect from '../utils/DZSelect.vue';
import { formatText } from '../../utils/formatText.js';
import { ItemEffect } from '@dinorpg/core/models/enums/ItemEffect.js';
import { ItemType } from '@dinorpg/core/models/enums/ItemType.js';
import { useTutorialStore } from '../../store/tutorialStore.js';
import { sessionStore } from '../../store/sessionStore.ts';
import { refreshTreasureTicket } from '../../utils/refreshGold.ts';

export default defineComponent({
	name: 'InventoryTab',
	components: {
		DZSelect
	},
	data() {
		return {
			dinozStore: dinozStore(),
			tutorialStore: useTutorialStore(),
			allItemsData: [] as Array<ItemFiche>,
			itemNameList: itemNameList,
			userStore: userStore(),
			sortOption: userStore().getSortOption,
			sortOptions: ['default', 'nameAsc', 'nameDesc', 'priceAsc', 'priceDesc', 'qtyAsc', 'qtyDesc'].map(o => ({
				value: o,
				label: this.$t(`dinozPage.inventory.sort.${o}`)
			})),
			hidden: true as boolean
		};
	},
	methods: {
		getItemIconName(itemId: number) {
			if (itemId >= 120 && itemId <= 129) {
				return 'gold';
			}
			return itemNameList[itemId];
		},
		getItemDescriptionKey(item: ItemFiche) {
			if (item.itemId >= 120 && item.itemId <= 129) {
				return 'gold1';
			}
			return item.name;
		},
		goToItemShop() {
			this.$router.push({
				name: 'ShopItems',
				params: { name: 'flying' }
			});
		},
		isFull(item: ItemFiche): boolean {
			return (item.quantity ?? 0) >= (item.maxQuantity ?? 0);
		},
		async useItem(item: ItemFiche): Promise<void> {
			if ((item.quantity ?? 0) <= 0) return;
			if (item.itemId === Item.TREASURE_COUPON) {
				sessionStore().setTabAccount(1);
				await this.$router.push('/bank');
				return;
			}
			const dinozId = this.$route.params.id as string;
			const res = await this.$confirm({
				message: this.$t(`dinozPage.inventory.confirmUse`, {
					name: this.$t(`items.name.${itemNameList[item.itemId]}`)
				}),
				header: this.$t('popup.attention'),
				acceptLabel: this.$t('popup.accept'),
				rejectLabel: this.$t('popup.reject'),
				icon: 'pi pi-trash'
			});
			if (!res) return;
			try {
				const result = await InventoryService.useInventoryItem(item.itemId, +dinozId);
				await this.resfreshInventory();
				const categories = result.effects.map(effect => effect.category);
				const createdDinoz = result.createdDinoz;
				if (createdDinoz) {
					const dinozList = [...this.dinozStore.getDinozList, createdDinoz];
					this.dinozStore.setDinozList(dinozList);
				}
				if (categories.includes(ItemEffect.GOLD)) {
					await this.$refreshGold();
				}
				if (
					result.effects.some(effect => effect.category === ItemEffect.SPECIAL && effect.effect === 'treasure_ticket')
				) {
					await refreshTreasureTicket();
				}
				if (categories.includes(ItemEffect.HEAL)) {
					try {
						await this.tutorialStore.load();
					} catch (err) {
						console.error('[tutorial] Failed to refresh tutorial after healing', err);
					}
					/*
					 * L'objectif burger donne 500 pièces d'or.
					 * On actualise donc également le wallet.
					 */
					await this.$refreshGold();
				}
				if (
					categories.some(category =>
						[
							ItemEffect.ACTION,
							ItemEffect.HEAL,
							ItemEffect.RESURRECT,
							ItemEffect.SPHERE,
							ItemEffect.QUEST,
							ItemEffect.SPECIAL
						].includes(category)
					)
				) {
					eventBus.emit('refreshDinoz', true);
				}
				for (const effect of result.effects) {
					let message: string;
					switch (effect.category) {
						case ItemEffect.SPECIAL:
							if (effect.effect === 'treasure_ticket') {
								message = this.$t('toast.special.box_treasure_ticket', {
									qty: effect.quantity
								});
							} else {
								message = this.$t(`toast.special.${effect.value}`, {
									value: this.$t(`items.name.${effect.effect}`),
									qty: effect.quantity
								});
							}
							break;
						case ItemEffect.SPHERE:
							message = this.$t(`toast.sphere`, {
								value: this.$t(`skill.name.${effect.value}`)
							});
							break;
						case ItemEffect.TRANSE_NOCTURNE:
							message = this.$t(`toast.transeNocturneBonus`, {
								elements: effect.value
							});
							break;
						case ItemEffect.QUEST:
							message = this.$t(String(effect.value));
							break;
						case ItemEffect.RESURRECT:
							message = this.$t(`toast.${effect.category}`);
							break;
						case ItemEffect.EGG:
							message = this.$t(`toast.egg`, {
								value: this.$t(`race.name.${effect.value}`)
							});
							break;
						default:
							message =
								typeof effect.value === 'number'
									? this.$t(`toast.${effect.category}`, { value: effect.value }, effect.value)
									: this.$t(`toast.${effect.category}`, { value: effect.value });
							break;
					}
					this.$toast.open({
						message: formatText(message),
						type: 'info',
						...(effect.category === ItemEffect.TRANSE_NOCTURNE ? { duration: 6000 } : {})
					});
				}
				if (createdDinoz) {
					await this.$router.push({
						name: 'DinozPage',
						params: {
							id: createdDinoz.id
						}
					});
				}
			} catch (error) {
				errorHandler.handle(error, this.$toast);
			}
		},
		async equipItem(item: ItemFiche): Promise<void> {
			if ((item.quantity ?? 0) > 0) {
				if (item.itemType === ItemType.MAGICAL) {
					const res = await this.$confirm({
						message: this.$t(`dinozPage.inventory.confirmEquipMagicItem`),
						header: this.$t('popup.attention'),
						acceptLabel: this.$t('popup.accept'),
						rejectLabel: this.$t('popup.reject'),
						icon: 'pi pi-exclamation-triangle'
					}).catch(() => false);
					if (!res) return;
				}
				const dinozId = parseInt(this.$route.params.id as string);
				try {
					const result = await InventoryService.equipInventoryItem(dinozId, item.itemId, true);
					await this.resfreshInventory();
					eventBus.emit('equipItem', result.items);
					if (result.refreshDinoz) {
						eventBus.emit('refreshDinoz', true);
					}
				} catch (error) {
					console.error('[equipItem] Erreur backend :', error);
					errorHandler.handle(error, this.$toast);
					return;
				}
			}
		},
		sortItems() {
			switch (this.sortOption) {
				case 'nameAsc':
					this.allItemsData.sort((a, b) =>
						this.$t(`items.name.${this.itemNameList[a.itemId]}`).localeCompare(
							this.$t(`items.name.${this.itemNameList[b.itemId]}`)
						)
					);
					break;
				case 'nameDesc':
					this.allItemsData.sort((a, b) =>
						this.$t(`items.name.${this.itemNameList[b.itemId]}`).localeCompare(
							this.$t(`items.name.${this.itemNameList[a.itemId]}`)
						)
					);
					break;
				case 'priceAsc':
					this.allItemsData.sort((a, b) => a.price - b.price);
					break;
				case 'priceDesc':
					this.allItemsData.sort((a, b) => b.price - a.price);
					break;
				case 'qtyAsc':
					this.allItemsData.sort((a, b) => (a.quantity ?? 0) - (b.quantity ?? 0));
					break;
				case 'qtyDesc':
					this.allItemsData.sort((a, b) => (b.quantity ?? 0) - (a.quantity ?? 0));
					break;
				default:
					this.allItemsData.sort((a, b) => a.itemId - b.itemId);
			}
			this.userStore.setSortOption(this.sortOption);
		},
		async resfreshInventory(): Promise<void> {
			const items = await InventoryService.getAllItemsData();
			this.allItemsData = items.map(i => {
				const itemId = i.id as Item;
				return {
					...itemList[itemId],
					maxQuantity: i.maxQuantity,
					quantity: i.quantity
				};
			});
			//console.log(this.allItemsData);
			this.sortOption = this.userStore.getSortOption;
			this.sortItems();
		}
	},
	async mounted(): Promise<void> {
		try {
			await this.resfreshInventory();
		} catch (err) {
			errorHandler.handle(err, this.$toast);
			return;
		}
		eventBus.on('refreshInventory', async () => {
			await this.resfreshInventory();
		});
	},
	unmounted() {
		eventBus.off('refreshInventory');
	}
});
</script>

<style lang="scss" scoped>
.inventory {
	width: 95%;
	table {
		width: 100%;
		margin-top: 10px;
		margin-bottom: 5px;
		tr {
			th {
				background-color: #ddb084;
				color: #874b2e;
				font-size: 10pt;
				font-variant: small-caps;
				padding-left: 5px;
				border-bottom: 1px solid #874b2e;
			}
			&.even {
				background-color: #ddb084;
			}
			&:hover td {
				background-color: #734945;
			}
		}
		td {
			vertical-align: middle;
			height: 34.5px;
		}
	}
}
.wrapperMenu {
	padding-left: 5px;
	padding-right: 5px;
	margin-top: 5px;
	margin-bottom: 5px;
	font-size: 8pt;
	border: 1px dashed rgba(0, 0, 0, 0.1);
	text-align: center;
	cursor: pointer;
	&:hover {
		background-color: #9a4029;
		color: #fce3bc;
	}
}
.hidden {
	max-height: 0;
}
.shown {
	max-height: 54px;
}
.wrapper {
	overflow: hidden;
	transition: max-height 0.2s ease-out;
	padding-left: 5px;
	padding-right: 5px;
	margin-top: 5px;
	margin-bottom: 5px;
	font-size: 8pt;
	.label {
		display: flex;
		justify-content: space-around;
	}
	&.shown {
		overflow: visible;
	}
	.sort-select {
		width: 100%;
	}
}
.name {
	color: white;
	min-width: 163px;
	font-size: 10pt !important;
	line-height: 11pt;
	font-variant: small-caps;
	cursor: help;
	vertical-align: middle;
	img {
		display: inline-block;
		margin-right: 5px;
		border: 1px solid #ae6733;
		vertical-align: middle;
	}
	p {
		display: inline-block;
		margin: 1px;
		vertical-align: middle;
	}
}
.type {
	font-weight: bold;
	text-align: center;
	color: #bc683c;
}
.full {
	color: yellow !important;
	cursor: help;
}
.act {
	padding-left: 5px;
	text-align: center;
	vertical-align: middle;
	a {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		vertical-align: middle;
		padding: 4px;
		margin: 0 2px;
		border-radius: 4px;
		transition: background-color 0.2s;
	}
	img {
		display: block;
	}
}
.qty {
	color: white;
	font-weight: bold;
	text-align: center;
	padding-left: 4px;
	padding-right: 4px;
	vertical-align: middle;
	& > div {
		height: 100%;
		display: flex;
		justify-content: center;
		align-items: center;
	}
}
.off:hover {
	background-color: transparent;
}
.on:hover {
	cursor: pointer;
	background-color: rgba(255, 255, 255, 0.15);
}
</style>
