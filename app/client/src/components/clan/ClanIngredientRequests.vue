<template>
	<div class="ingredient-requests">
		<div class="section-header">
			<p>{{ $t('clan.ingredientRequests.title') }}</p>

			<DZButton size="small" :disabled="busy" @click="refresh">
				{{ $t('clan.ingredientRequests.refresh') }}
			</DZButton>
		</div>

		<template v-if="loaded">
			<div v-if="!hasPendingRequest" class="request-panel">
				<h4>{{ $t('clan.ingredientRequests.create') }}</h4>

				<form @submit.prevent="submitRequest">
					<div v-for="(line, index) in draft" :key="index" class="ingredient-line">
						<select v-model.number="line.itemId" :disabled="busy">
							<option :value="0" disabled>
								{{ $t('clan.ingredientRequests.selectIngredient') }}
							</option>

							<option
								v-for="ingredient in catalog"
								:key="ingredient.ingredientId"
								:value="ingredient.ingredientId"
								:disabled="isAlreadySelected(ingredient.ingredientId, index)"
							>
								{{ $t(`ingredients.name.${ingredient.name}`) }}
								({{ getStock(ingredient.ingredientId) }})
							</option>
						</select>

						<input
							v-model.number="line.quantity"
							type="number"
							min="1"
							step="1"
							:disabled="busy"
							:aria-label="$t('clan.ingredientRequests.quantity')"
						/>

						<button
							v-if="draft.length > 1"
							type="button"
							class="remove-button"
							:disabled="busy"
							:aria-label="$t('clan.ingredientRequests.removeIngredient')"
							@click="draft.splice(index, 1)"
						>
							×
						</button>
					</div>

					<DZButton size="small" :disabled="busy || draft.length >= catalog.length" @click="addIngredient">
						{{ $t('clan.ingredientRequests.addIngredient') }}
					</DZButton>

					<textarea
						v-model="reason"
						maxlength="500"
						:disabled="busy"
						:placeholder="$t('clan.ingredientRequests.reason')"
					/>

					<DZButton type="submit" :disabled="busy || !isValidRequest">
						{{ $t('clan.ingredientRequests.submit') }}
					</DZButton>
				</form>
			</div>

			<DZDisclaimer v-else help :content="$t('clan.ingredientRequests.pendingHelp')" />

			<h4>
				{{ $t('clan.ingredientRequests.pending') }}
				({{ pendingRequests.length }})
			</h4>

			<p v-if="pendingRequests.length === 0" class="empty">
				{{ $t('clan.ingredientRequests.empty') }}
			</p>

			<div v-for="request in pendingRequests" :key="request.id" class="request-panel">
				<div class="request-header">
					<strong>{{ request.requesterName }}</strong>
					<span>{{ formatDate(request.createdAt) }}</span>
				</div>

				<div class="request-items">
					<div v-for="item in request.items" :key="item.ingredientId" class="requested-ingredient">
						<img
							:src="getImgURL('ingredients', getIngredientName(item.ingredientId))"
							:alt="$t(`ingredients.name.${getIngredientName(item.ingredientId)}`)"
						/>

						<span>
							{{ $t(`ingredients.name.${getIngredientName(item.ingredientId)}`) }}
							× {{ item.quantity }}
						</span>

						<small
							:class="{
								'insufficient-stock': getStock(item.ingredientId) < item.quantity
							}"
						>
							{{
								$t('clan.ingredientRequests.available', {
									quantity: getStock(item.ingredientId)
								})
							}}
						</small>
					</div>
				</div>

				<p v-if="request.reason" class="reason">
					{{ request.reason }}
				</p>

				<div class="request-actions">
					<template v-if="canManage && (!request.mine || isClanLeader)">
						<DZButton
							size="small"
							:disabled="busy || !hasEnoughStock(request)"
							@click="resolveRequest(request, 'ACCEPTED')"
						>
							{{ $t('clan.ingredientRequests.accept') }}
						</DZButton>

						<DZButton size="small" :disabled="busy" @click="resolveRequest(request, 'REFUSED')">
							{{ $t('clan.ingredientRequests.refuse') }}
						</DZButton>
					</template>

					<DZButton v-if="request.mine" size="small" :disabled="busy" @click="resolveRequest(request, 'CANCELLED')">
						{{ $t('clan.ingredientRequests.cancel') }}
					</DZButton>
				</div>
			</div>

			<template v-if="resolvedRequests.length > 0">
				<h4>{{ $t('clan.ingredientRequests.history') }}</h4>

				<div v-for="request in resolvedRequests" :key="request.id" class="request-panel resolved">
					<div class="request-header">
						<strong>{{ request.requesterName }}</strong>

						<span class="request-status" :class="request.status.toLowerCase()">
							{{ $t(`clan.ingredientRequests.status.${request.status}`) }}
						</span>
					</div>

					<div class="request-items">
						<div v-for="item in request.items" :key="item.ingredientId" class="requested-ingredient">
							<img
								:src="getImgURL('ingredients', getIngredientName(item.ingredientId))"
								:alt="getIngredientName(item.ingredientId)"
							/>

							<span>
								{{ $t(`ingredients.name.${getIngredientName(item.ingredientId)}`) }}
								× {{ item.quantity }}
							</span>
						</div>
					</div>

					<p v-if="request.reason" class="reason">
						{{ request.reason }}
					</p>

					<small v-if="request.resolvedAt">
						{{ formatDate(request.resolvedAt) }}
					</small>
				</div>
			</template>
		</template>
	</div>
</template>

<script lang="ts">
import type {
	ClanIngredientRequestDecision,
	ClanIngredientRequestDTO,
	ClanIngredientRequestLine
} from '@dinorpg/core/models/clan/clanIngredientRequest.js';
import { ingredientList } from '@dinorpg/core/models/ingredients/ingredientList.js';
import { defineComponent, type PropType } from 'vue';

import { ClanService } from '../../services/clan.service.js';
import { errorHandler } from '../../utils/errorHandler.js';
import DZButton from '../utils/DZButton.vue';
import DZDisclaimer from '../utils/DZDisclaimer.vue';
import { clanStore } from '../../store/clanStore.js';
import { userStore } from '../../store/userStore.js';

export default defineComponent({
	name: 'ClanIngredientRequests',

	components: {
		DZButton,
		DZDisclaimer
	},

	props: {
		clanId: {
			type: Number,
			required: true
		},
		stock: {
			type: Array as PropType<{ ingredientId: number; quantity: number }[]>,
			required: true
		}
	},

	emits: ['changed'],

	data() {
		return {
			catalog: Object.values(ingredientList),
			requests: [] as ClanIngredientRequestDTO[],
			draft: [{ itemId: 0, quantity: 1 }] as ClanIngredientRequestLine[],
			reason: '',
			canManage: false,
			busy: false,
			loaded: false,
			clanStore: clanStore(),
			userStore: userStore()
		};
	},

	computed: {
		isClanLeader(): boolean {
			const clan = this.clanStore.getClan;

			return clan?.id === this.clanId && clan.leader.id === this.userStore.id;
		},
		pendingRequests(): ClanIngredientRequestDTO[] {
			return this.requests.filter(request => request.status === 'PENDING');
		},

		resolvedRequests(): ClanIngredientRequestDTO[] {
			return this.requests.filter(request => request.status !== 'PENDING');
		},

		hasPendingRequest(): boolean {
			return this.pendingRequests.some(request => request.mine);
		},

		isValidRequest(): boolean {
			const ids = this.draft.map(line => line.itemId);

			return (
				this.draft.length > 0 &&
				new Set(ids).size === ids.length &&
				this.draft.every(line => {
					const ingredient = this.catalog.find(item => item.ingredientId === line.itemId);

					return (
						!!ingredient &&
						Number.isInteger(line.quantity) &&
						line.quantity > 0 &&
						line.quantity <= Math.round(ingredient.maxQuantity * 1.5)
					);
				})
			);
		}
	},

	methods: {
		getStock(ingredientId: number): number {
			return this.stock.find(ingredient => ingredient.ingredientId === ingredientId)?.quantity ?? 0;
		},

		getIngredientName(ingredientId: number): string {
			return ingredientList[ingredientId as keyof typeof ingredientList]?.name ?? String(ingredientId);
		},

		formatDate(date: string): string {
			return new Date(date).toLocaleString();
		},

		isAlreadySelected(ingredientId: number, currentIndex: number): boolean {
			return this.draft.some((line, index) => index !== currentIndex && line.itemId === ingredientId);
		},

		hasEnoughStock(request: ClanIngredientRequestDTO): boolean {
			return request.items.every(item => this.getStock(item.ingredientId) >= item.quantity);
		},

		addIngredient(): void {
			if (this.draft.length >= this.catalog.length) return;

			this.draft.push({
				itemId: 0,
				quantity: 1
			});
		},

		async load(): Promise<void> {
			const response = await ClanService.getIngredientRequests(this.clanId);

			this.requests = response.requests;
			this.canManage = response.canManage;
			this.loaded = true;
		},

		async refresh(): Promise<void> {
			if (this.busy) return;

			this.busy = true;

			try {
				await this.load();
				this.$emit('changed');
			} catch (error) {
				errorHandler.handle(error, this.$toast);
			} finally {
				this.busy = false;
			}
		},

		async submitRequest(): Promise<void> {
			if (this.busy || !this.isValidRequest || this.hasPendingRequest) {
				return;
			}

			this.busy = true;

			try {
				await ClanService.createIngredientRequest(this.clanId, {
					ingredients: this.draft.map(line => ({
						itemId: line.itemId,
						quantity: line.quantity
					})),
					reason: this.reason.trim() || undefined
				});

				this.draft = [{ itemId: 0, quantity: 1 }];
				this.reason = '';

				this.$toast.open({
					message: this.$t('toast.clanIngredientRequest.created'),
					type: 'success'
				});

				await this.load();
			} catch (error) {
				errorHandler.handle(error, this.$toast);
			} finally {
				this.busy = false;
			}
		},

		async resolveRequest(request: ClanIngredientRequestDTO, decision: ClanIngredientRequestDecision): Promise<void> {
			if (this.busy) return;

			this.busy = true;

			try {
				const confirmed = await this.$confirm({
					message: this.$t(`clan.ingredientRequests.confirm.${decision}`),
					header: this.$t('popup.attention'),
					acceptLabel: this.$t('popup.accept'),
					rejectLabel: this.$t('popup.reject')
				});

				if (!confirmed) return;

				await ClanService.resolveIngredientRequest(this.clanId, request.id, decision);

				this.$toast.open({
					message: this.$t('toast.clanIngredientRequest.resolved'),
					type: 'success'
				});

				this.$emit('changed');

				await this.load();
			} catch (error) {
				errorHandler.handle(error, this.$toast);

				// Actualiser les stocks si un autre membre
				// a traité une demande entre-temps.
				this.$emit('changed');

				try {
					await this.load();
				} catch (refreshError) {
					errorHandler.handle(refreshError, this.$toast);
				}
			} finally {
				this.busy = false;
			}
		}
	},

	async created() {
		await this.refresh();
	}
});
</script>

<style lang="scss" scoped>
.ingredient-requests {
	margin: 10px;
	padding: 10px;
	border-top: 2px solid #bc683c;
	color: #783f24;
}
.section-header,
.request-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.section-header {
	flex-wrap: wrap;
}

.request-panel {
	margin: 8px 0;
	padding: 10px;
	background-color: #fbd7a2;
	border: 1px solid #d29a62;
	border-radius: 6px;
}

.ingredient-line {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-bottom: 6px;

	select {
		flex: 1;
		min-width: 0;
	}

	input {
		width: 65px;
	}
}

select,
input,
textarea {
	box-sizing: border-box;
	padding: 5px;
	color: #783f24;
	background-color: #fff1d2;
	border: 1px solid #bc683c;
	border-radius: 4px;
}

textarea {
	display: block;
	width: 100%;
	min-height: 65px;
	margin: 10px 0;
	resize: vertical;
}

.remove-button {
	cursor: pointer;
	background-color: #bc683c;
	border: 0;
	border-radius: 4px;
	color: white;
	font-weight: bold;
}

.request-items {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin: 8px 0;
}

.requested-ingredient {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 5px;

	img {
		object-fit: contain;
		width: 24px;
		height: 24px;
	}

	small {
		margin-left: auto;
	}
}

.request-header span,
.empty {
	font-size: 12px;
}

.reason {
	padding: 6px;
	background-color: #fce3bb;
	border-radius: 4px;
	font-size: 13px;
	white-space: pre-wrap;
	overflow-wrap: anywhere;
}

.request-actions {
	display: flex;
	justify-content: flex-end;
	flex-wrap: wrap;
	gap: 6px;
	margin-top: 10px;
}

.request-status {
	font-weight: bold;
}

.accepted {
	color: #46742f;
}

.refused,
.insufficient-stock {
	color: #a53426;
}

.cancelled {
	color: #777;
}

.resolved {
	background-color: #fce3bb;
}
</style>
