<template>
	<div class="demon-shop-page">
		<div class="demon-shop-header">
			<TitleHeader :title="$t('pageTitle.demonShop')" :header="$t('shop.demon.header')" />
			<div class="tickets-balance">
				<span>{{ $t('shop.demon.balance', { count: beautifulNumber(demonTickets) }) }}</span>
				<img :src="getImgURL('icons', 'demon_ticket')" :alt="$t('leftPanel.wallets.demonTicket')" />
			</div>
		</div>

		<div v-if="loading" class="loading-box">
			<Loading />
		</div>

		<template v-else>
			<!-- SECTION SACRIFICE -->
			<section class="demon-section">
				<div class="section-banner">{{ $t('shop.demon.sacrificeTitle') }}</div>
				<DZDisclaimer help round :content="$t('shop.demon.sacrificeHelp')" />

				<p v-if="sacrificeCandidates.length === 0" class="empty-notice">
					{{ $t('shop.demon.noSacrificeCandidates') }}
				</p>

				<div v-else class="cards-list">
					<div v-for="dinoz in sacrificeCandidates" :key="`sac-${dinoz.id}`" class="dinoz-card-wrapper">
						<div class="dinoz-card">
							<div class="dinoz-visual">
								<Suspense>
									<DinozAnimation class="dino-img" :display="dinoz.display" flip :life="1" />
									<template #fallback>
										<div class="visual-loading"><Loading /></div>
									</template>
								</Suspense>
							</div>
							<div class="dinoz-center">
								<div class="dinoz-name-pill">
									{{ $t('shop.demon.dinozLabel', { name: dinoz.name, level: dinoz.level }) }}
								</div>
								<div class="dinoz-elements">
									<Elements
										:fire="dinoz.nbrUpFire"
										:wood="dinoz.nbrUpWood"
										:water="dinoz.nbrUpWater"
										:lightning="dinoz.nbrUpLightning"
										:air="dinoz.nbrUpAir"
									/>
								</div>
								<div class="dinoz-sub-actions">
									<DZButton
										class="bSmall details-btn"
										:class="{ active: isDetailsOpen(`sac-${dinoz.id}`) }"
										@click="toggleDetails(`sac-${dinoz.id}`)"
									>
										{{ $t('shop.demon.details') }}
									</DZButton>
								</div>
							</div>
							<div class="dinoz-right">
								<div class="ticket-pill gain">
									<span>+{{ beautifulNumber(dinoz.tickets) }}</span>
									<img :src="getImgURL('icons', 'demon_ticket')" alt="ticket" />
								</div>
								<DZButton class="action-btn" :disabled="busy" @click="confirmSacrifice(dinoz)">
									{{ $t('shop.demon.sacrificeButton') }}
								</DZButton>
							</div>
						</div>

						<div v-if="isDetailsOpen(`sac-${dinoz.id}`)" class="skills-panel">
							<DZTable>
								<tr>
									<th class="name">{{ $t('dinozPage.details.th.comp') }}</th>
									<th class="type">{{ $t('common.type') }}</th>
								</tr>
								<tr v-for="skill in resolveSkills(dinoz.skills)" :key="skill.id">
									<td class="name">
										<SkillTooltip :skill="skill.id">
											<img
												v-for="(element, idx) in skill.element"
												:key="idx"
												:src="getImgURL('elements', `elem_${elementKey(element)}`)"
												:alt="elementKey(element)"
											/>
											<p>{{ $t(`skill.name.${skill.name}`) }}</p>
										</SkillTooltip>
									</td>
									<td class="type">
										<Tippy theme="normal">
											{{ skill.type }}
											<template #content>
												<h1 v-html="formatContent($t(`dinozPage.details.type.name.${skill.type}`))" />
												<p v-html="formatContent($t(`dinozPage.details.type.description.${skill.type}`))" />
											</template>
										</Tippy>
									</td>
								</tr>
							</DZTable>
						</div>
					</div>
				</div>
			</section>

			<!-- SECTION ACHAT -->
			<section class="demon-section">
				<div class="section-banner">{{ $t('shop.demon.buyTitle') }}</div>
				<DZDisclaimer help round :content="$t('shop.demon.buyHelp')" />

				<div class="cards-list">
					<!-- 1. DINOZ DÉMONS (NIVEAU 10) -->
					<div v-for="offer in demonOffers" :key="`offer-${offer.id}`" class="dinoz-card-wrapper">
						<div class="dinoz-card">
							<div class="dinoz-visual">
								<Suspense>
									<DinozAnimation class="dino-img" :display="offer.display" flip :life="1" />
									<template #fallback>
										<div class="visual-loading"><Loading /></div>
									</template>
								</Suspense>
							</div>
							<div class="dinoz-center">
								<div class="dinoz-name-pill">
									{{
										$t('shop.demon.dinozLabel', {
											name: $t(`race.name.${raceList[offer.raceId].name}`),
											level: offer.level
										})
									}}
								</div>
								<div class="dinoz-elements">
									<Elements
										:fire="offer.nbrUpFire"
										:wood="offer.nbrUpWood"
										:water="offer.nbrUpWater"
										:lightning="offer.nbrUpLightning"
										:air="offer.nbrUpAir"
									/>
								</div>
								<div class="dinoz-sub-actions">
									<Tippy theme="normal" :interactive="false">
										<DZButton
											class="bSmall details-btn"
											:class="{ active: isDetailsOpen(`offer-${offer.id}`) }"
											@click="toggleDetails(`offer-${offer.id}`)"
										>
											{{ $t('shop.demon.details') }}
										</DZButton>
										<template #content>
											<div class="levelup-history-tooltip">
												<h1>{{ $t('shop.demon.levelUpHistoryTitle') }}</h1>
												<div class="history-list">
													<p v-for="racialId in offer.racialSkills" :key="racialId" class="history-row">
														<strong>{{ $t('shop.demon.levelStepLabel', { level: 1 }) }}</strong>
														<img :src="getImgURL('elements', 'elem_void')" alt="void" />
														<span>{{ getSkillDisplayName(racialId) }}</span>
													</p>
													<p v-for="step in offer.levelUpHistory" :key="step.level" class="history-row">
														<strong>{{ $t('shop.demon.levelStepLabel', { level: step.level }) }}</strong>
														<img
															:src="getImgURL('elements', `elem_${elementKey(step.element)}`)"
															:alt="elementKey(step.element)"
														/>
														<span v-if="step.kind === 'skill' && step.skillId">{{
															getSkillDisplayName(step.skillId)
														}}</span>
														<em v-else>{{ $t('shop.demon.unlockStep') }}</em>
													</p>
												</div>
											</div>
										</template>
									</Tippy>
								</div>
							</div>
							<div class="dinoz-right">
								<div class="ticket-pill cost">
									<span>{{ beautifulNumber(offer.price) }}</span>
									<img :src="getImgURL('icons', 'demon_ticket')" alt="ticket" />
								</div>
								<DZButton class="action-btn" :disabled="busy" @click="confirmBuyDemon(offer)">
									{{ $t('shop.demon.buyButton') }}
								</DZButton>
							</div>
						</div>

						<div v-if="isDetailsOpen(`offer-${offer.id}`)" class="skills-panel">
							<DZTable>
								<tr>
									<th class="name">{{ $t('dinozPage.details.th.comp') }}</th>
									<th class="type">{{ $t('common.type') }}</th>
								</tr>
								<tr v-for="skill in resolveSkills(offer.skills)" :key="skill.id">
									<td class="name">
										<SkillTooltip :skill="skill.id">
											<img
												v-for="(element, idx) in skill.element"
												:key="idx"
												:src="getImgURL('elements', `elem_${elementKey(element)}`)"
												:alt="elementKey(element)"
											/>
											<p>{{ $t(`skill.name.${skill.name}`) }}</p>
										</SkillTooltip>
									</td>
									<td class="type">
										<Tippy theme="normal">
											{{ skill.type }}
											<template #content>
												<h1 v-html="formatContent($t(`dinozPage.details.type.name.${skill.type}`))" />
												<p v-html="formatContent($t(`dinozPage.details.type.description.${skill.type}`))" />
											</template>
										</Tippy>
									</td>
								</tr>
							</DZTable>
						</div>
					</div>

					<!-- 2. ANCIENS DINOZ SACRIFIÉS (RACHETABLES) -->
					<div v-for="dinoz in sacrificedDinoz" :key="`revive-${dinoz.id}`" class="dinoz-card-wrapper">
						<div class="dinoz-card">
							<div class="dinoz-visual">
								<Suspense>
									<DinozAnimation class="dino-img" :display="dinoz.display" flip :life="1" />
									<template #fallback>
										<div class="visual-loading"><Loading /></div>
									</template>
								</Suspense>
							</div>
							<div class="dinoz-center">
								<div class="dinoz-name-pill">
									{{ $t('shop.demon.dinozLabel', { name: dinoz.name, level: dinoz.level }) }}
								</div>
								<div class="dinoz-elements">
									<Elements
										:fire="dinoz.nbrUpFire"
										:wood="dinoz.nbrUpWood"
										:water="dinoz.nbrUpWater"
										:lightning="dinoz.nbrUpLightning"
										:air="dinoz.nbrUpAir"
									/>
								</div>
								<div class="dinoz-sub-actions">
									<DZButton
										class="bSmall details-btn"
										:class="{ active: isDetailsOpen(`revive-${dinoz.id}`) }"
										@click="toggleDetails(`revive-${dinoz.id}`)"
									>
										{{ $t('shop.demon.details') }}
									</DZButton>
								</div>
							</div>
							<div class="dinoz-right">
								<div class="ticket-pill cost">
									<span>{{ beautifulNumber(dinoz.tickets) }}</span>
									<img :src="getImgURL('icons', 'demon_ticket')" alt="ticket" />
								</div>
								<DZButton class="action-btn" :disabled="busy" @click="confirmRevive(dinoz)">
									{{ $t('shop.demon.buyButton') }}
								</DZButton>
							</div>
						</div>

						<div v-if="isDetailsOpen(`revive-${dinoz.id}`)" class="skills-panel">
							<DZTable>
								<tr>
									<th class="name">{{ $t('dinozPage.details.th.comp') }}</th>
									<th class="type">{{ $t('common.type') }}</th>
								</tr>
								<tr v-for="skill in resolveSkills(dinoz.skills)" :key="skill.id">
									<td class="name">
										<SkillTooltip :skill="skill.id">
											<img
												v-for="(element, idx) in skill.element"
												:key="idx"
												:src="getImgURL('elements', `elem_${elementKey(element)}`)"
												:alt="elementKey(element)"
											/>
											<p>{{ $t(`skill.name.${skill.name}`) }}</p>
										</SkillTooltip>
									</td>
									<td class="type">
										<Tippy theme="normal">
											{{ skill.type }}
											<template #content>
												<h1 v-html="formatContent($t(`dinozPage.details.type.name.${skill.type}`))" />
												<p v-html="formatContent($t(`dinozPage.details.type.description.${skill.type}`))" />
											</template>
										</Tippy>
									</td>
								</tr>
							</DZTable>
						</div>
					</div>
				</div>
			</section>

			<div class="footer-actions">
				<DZButton @click="goBack()">{{ $t('button.back') }}</DZButton>
			</div>
		</template>
	</div>
</template>

<script lang="ts">
import { DINOZ_STATE } from '@dinorpg/core/models/dinoz/dinozState.js';
import { raceList } from '@dinorpg/core/models/dinoz/raceList.js';
import { ElementType } from '@dinorpg/core/models/enums/ElementType.js';
import type { DemonShopDinozSummary, DemonShopOfferFiche } from '@dinorpg/core/models/shop/demonShop.js';
import type { SkillDetails } from '@dinorpg/core/models/skills/skillDetails.js';
import { skillList } from '@dinorpg/core/models/skills/skillList.js';
import { defineAsyncComponent, defineComponent } from 'vue';

import Elements from '../components/dinoz/Elements.vue';
import SkillTooltip from '../components/dinoz/SkillTooltip.vue';
import DZButton from '../components/utils/DZButton.vue';
import DZDisclaimer from '../components/utils/DZDisclaimer.vue';
import DZTable from '../components/utils/DZTable.vue';
import TitleHeader from '../components/utils/TitleHeader.vue';
import { ShopService } from '../services';
import { dinozStore } from '../store/dinozStore';
import { userStore } from '../store/userStore';
import { beautifulNumber } from '../utils/beautifulNumber';
import { errorHandler } from '../utils/errorHandler';

const ELEMENT_KEY_MAP: Record<ElementType, string> = {
	[ElementType.FIRE]: 'fire',
	[ElementType.WOOD]: 'wood',
	[ElementType.WATER]: 'water',
	[ElementType.LIGHTNING]: 'lightning',
	[ElementType.AIR]: 'air',
	[ElementType.VOID]: 'void'
};

export default defineComponent({
	name: 'DemonShopPage',
	components: {
		DZButton,
		DZDisclaimer,
		DZTable,
		Elements,
		SkillTooltip,
		TitleHeader,
		DinozAnimation: defineAsyncComponent(() => import('../components/dinoz/DinozAnimation.vue'))
	},
	data() {
		return {
			uStore: userStore(),
			dStore: dinozStore(),
			raceList,
			loading: true,
			busy: false,
			demonTickets: 0,
			sacrificeCandidates: [] as DemonShopDinozSummary[],
			demonOffers: [] as DemonShopOfferFiche[],
			sacrificedDinoz: [] as DemonShopDinozSummary[],
			openDetails: {} as Record<string, boolean>
		};
	},
	async mounted() {
		await this.loadShop();
	},
	methods: {
		beautifulNumber,
		elementKey(element: ElementType): string {
			return ELEMENT_KEY_MAP[element] ?? 'void';
		},
		getSkillById(skillId: number): SkillDetails | undefined {
			return (skillList as unknown as Readonly<Record<number, SkillDetails>>)[skillId];
		},
		getSkillDisplayName(skillId: number): string {
			const skill = this.getSkillById(skillId);
			return skill ? this.$t(`skill.name.${skill.name}`).toString() : `#${skillId}`;
		},
		resolveSkills(skillIds: number[]): SkillDetails[] {
			return skillIds
				.map(id => this.getSkillById(id))
				.filter((s): s is SkillDetails => Boolean(s))
				.sort((a, b) => {
					const elA = a.element[0] ?? 99;
					const elB = b.element[0] ?? 99;
					if (elA !== elB) return elA - elB;
					return a.id - b.id;
				});
		},
		isDetailsOpen(key: string): boolean {
			return Boolean(this.openDetails[key]);
		},
		toggleDetails(key: string): void {
			this.openDetails[key] = !this.openDetails[key];
		},
		async loadShop(): Promise<void> {
			this.loading = true;
			try {
				const data = await ShopService.getDemonShop();
				this.demonTickets = data.demonTickets;
				this.sacrificeCandidates = data.sacrificeCandidates;
				this.demonOffers = data.demonOffers;
				this.sacrificedDinoz = data.sacrificedDinoz;
				this.uStore.setDemonTicket(data.demonTickets);
			} catch (err) {
				errorHandler.handle(err, this.$toast);
				await this.goBack();
			} finally {
				this.loading = false;
			}
		},
		async confirmSacrifice(dinoz: DemonShopDinozSummary): Promise<void> {
			if (this.busy) return;
			if (!dinoz.canSacrifice && dinoz.blockedReason) {
				this.$toast.open({
					message: this.$t(`toast.${dinoz.blockedReason}`).toString(),
					type: 'error'
				});
				return;
			}
			const confirmed = await this.$confirm({
				message: this.$t('shop.demon.confirmSacrifice', {
					name: dinoz.name,
					tickets: beautifulNumber(dinoz.tickets)
				}),
				header: this.$t('popup.attention'),
				acceptLabel: this.$t('popup.accept'),
				rejectLabel: this.$t('popup.reject'),
				icon: 'pi pi-exclamation-triangle'
			});
			if (!confirmed) return;

			this.busy = true;
			try {
				const res = await ShopService.sacrificeDinoz(dinoz.id);
				this.uStore.setDemonTicket(res.demonTickets);
				this.$toast.success(
					this.$t('shop.demon.sacrificeSuccess', {
						name: dinoz.name,
						tickets: beautifulNumber(res.ticketsGained)
					}).toString()
				);
				const remainingAtCemetery = this.sacrificeCandidates.filter(candidate => candidate.id !== dinoz.id);
				await this.dStore.refreshDinozMenu({ silent: true }, { force: true });

				if (remainingAtCemetery.length > 0) {
					if (this.dStore.getCurrentDinozId === dinoz.id) {
						this.dStore.setCurrentDinozId(remainingAtCemetery[0].id);
					}
					await this.loadShop();
				} else {
					const firstActive = this.dStore.getDinozList.find(
						d => d.state !== DINOZ_STATE.frozen && d.state !== DINOZ_STATE.sacrificed
					);
					if (this.dStore.getCurrentDinozId === dinoz.id && firstActive) {
						this.dStore.setCurrentDinozId(firstActive.id);
					}
					await this.$router.push({ name: 'NewsPage' });
				}
			} catch (err) {
				errorHandler.handle(err, this.$toast);
			} finally {
				this.busy = false;
			}
		},
		async confirmBuyDemon(offer: DemonShopOfferFiche): Promise<void> {
			if (this.busy) return;
			const raceName = this.$t(`race.name.${this.raceList[offer.raceId].name}`).toString();
			const confirmed = await this.$confirm({
				message: this.$t('shop.demon.confirmBuyDemon', {
					race: raceName,
					price: beautifulNumber(offer.price)
				}),
				header: this.$t('popup.attention'),
				acceptLabel: this.$t('popup.accept'),
				rejectLabel: this.$t('popup.reject'),
				icon: 'pi pi-exclamation-triangle'
			});
			if (!confirmed) return;

			this.busy = true;
			try {
				const res = await ShopService.buyDemonDinoz(offer.id);
				this.uStore.setDemonTicket(res.demonTickets);
				await this.dStore.refreshDinozMenu({ silent: true }, { force: true });
				this.$toast.success(this.$t('shop.demon.buyDemonSuccess', { race: raceName }).toString());
				await this.$router.push({
					name: 'DinozPage',
					params: { id: res.dinoz.id }
				});
			} catch (err) {
				errorHandler.handle(err, this.$toast);
			} finally {
				this.busy = false;
			}
		},
		async confirmRevive(dinoz: DemonShopDinozSummary): Promise<void> {
			if (this.busy) return;
			const confirmed = await this.$confirm({
				message: this.$t('shop.demon.confirmRevive', {
					name: dinoz.name,
					price: beautifulNumber(dinoz.tickets)
				}),
				header: this.$t('popup.attention'),
				acceptLabel: this.$t('popup.accept'),
				rejectLabel: this.$t('popup.reject'),
				icon: 'pi pi-exclamation-triangle'
			});
			if (!confirmed) return;

			this.busy = true;
			try {
				const res = await ShopService.reviveSacrificedDinoz(dinoz.id);
				this.uStore.setDemonTicket(res.demonTickets);
				await this.dStore.refreshDinozMenu({ silent: true }, { force: true });
				this.$toast.success(this.$t('shop.demon.reviveSuccess', { name: dinoz.name }).toString());
				await this.$router.push({
					name: 'DinozPage',
					params: { id: res.dinozId }
				});
			} catch (err) {
				errorHandler.handle(err, this.$toast);
			} finally {
				this.busy = false;
			}
		},
		async goBack(): Promise<void> {
			const activeDinoz = this.dStore.getDinozList.filter(
				d => d.state !== DINOZ_STATE.frozen && d.state !== DINOZ_STATE.sacrificed
			);
			const currentId = this.dStore.getCurrentDinozId;
			const targetId =
				(currentId && activeDinoz.some(d => d.id === currentId) ? currentId : activeDinoz[0]?.id) ?? undefined;
			if (targetId) {
				await this.$router.push({ name: 'DinozPage', params: { id: targetId } });
			} else {
				await this.$router.push({ name: 'NewsPage' });
			}
		}
	}
});
</script>

<style lang="scss" scoped>
.demon-shop-page {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding-left: 10px;
	padding-bottom: 16px;
	:deep(.button) {
		&::first-letter,
		& > span::first-letter {
			color: inherit;
		}
	}
}

.demon-shop-header {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;
}

.tickets-balance {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 6px 14px;
	margin-bottom: 2px;
	background: #9a4029;
	border: 1px solid #f7d99b;
	border-radius: 6px;
	color: #ffee92;
	font-weight: bold;
	font-size: 9.5pt;
	white-space: nowrap;
	img {
		width: 14px;
		height: 14px;
		object-fit: contain;
		image-rendering: pixelated;
	}
}

.loading-box {
	display: flex;
	justify-content: center;
	padding: 40px 0;
}

.demon-section {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.section-banner {
	background: #b05c30;
	color: #fbe7b5;
	font-weight: bold;
	font-size: 9.5pt;
	text-transform: uppercase;
	letter-spacing: 0.4px;
	padding: 5px 12px;
	border-radius: 4px;
}

.empty-notice {
	text-align: center;
	color: #8e3e26;
	font-style: italic;
	padding: 12px;
}

.cards-list {
	display: flex;
	flex-direction: column;
	gap: 16px;
	margin-top: 6px;
}

.dinoz-card-wrapper {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.dinoz-card {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	min-height: 82px;
	padding: 8px 14px 8px 6px;
	background: linear-gradient(180deg, #c26f3c 0%, #b35f30 100%);
	border: 1.5px solid #e7c07b;
	border-radius: 12px;
	box-shadow: 0 2px 6px rgba(90, 35, 15, 0.25);
	position: relative;
}

.dinoz-visual {
	width: 130px;
	height: 76px;
	flex-shrink: 0;
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
	transform: scale(0.9);
	transform-origin: center center;
}

.dino-img {
	position: relative;
	bottom: 20px;
	left: -6px;
}

.visual-loading {
	width: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
}

.dinoz-center {
	flex: 1;
	min-width: 0;
	align-self: stretch;
	display: flex;
	flex-direction: column;
	justify-content: space-between;
	gap: 6px;
}

.dinoz-name-pill {
	display: inline-flex;
	align-items: center;
	align-self: flex-start;
	width: fit-content;
	min-height: 24px;
	box-sizing: border-box;
	background: #8e3a20;
	color: #ffee92;
	font-weight: bold;
	font-size: 10pt;
	line-height: 1.25;
	padding: 3px 12px;
	border-radius: 10px;
	max-width: 100%;
}

.dinoz-elements {
	max-width: 245px;
}

.dinoz-sub-actions {
	display: flex;
	align-items: center;
	gap: 8px;
}

.details-btn {
	margin: 0;
	&.active {
		background-image: url('../assets/button/button_small_hover.webp');
		color: white;
	}
}

.dinoz-right {
	align-self: stretch;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	justify-content: space-between;
	gap: 10px;
	flex-shrink: 0;
}

.action-btn {
	margin: 0;
}

.ticket-pill {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 5px;
	min-width: 88px;
	min-height: 24px;
	box-sizing: border-box;
	padding: 3px 12px;
	background: #8e3a20;
	border-radius: 10px;
	color: #ffee92;
	font-weight: bold;
	font-size: 9.5pt;
	line-height: 1.25;
	img {
		width: 14px;
		height: 14px;
		object-fit: contain;
		image-rendering: pixelated;
	}
}

.skills-panel {
	margin-top: 2px;
	:deep(table) {
		width: 100%;
	}
	td.name {
		vertical-align: middle;
		padding-left: 10px;
		:deep(> span) {
			display: inline-flex;
			align-items: center;
			gap: 6px;
			width: 100%;
		}
		img {
			width: 16px;
			height: 16px;
			flex-shrink: 0;
		}
		p {
			margin: 0;
			display: inline;
		}
	}
	td.type {
		text-align: center;
		font-weight: bold;
		width: 64px;
		cursor: help;
	}
}

.footer-actions {
	display: flex;
	justify-content: center;
	margin-top: 8px;
}

@media (max-width: 640px) {
	.dinoz-card {
		flex-direction: column;
		align-items: stretch;
		padding: 10px;
	}
	.dinoz-visual {
		margin: 0 auto;
	}
	.dinoz-right {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
	}
}
</style>

<style lang="scss">
.tippy-box[data-theme~='normal'] .levelup-history-tooltip {
	min-width: 210px;
	display: flex;
	flex-direction: column;
	align-items: center;
	h1 {
		width: 100%;
		text-align: center !important;
		padding-right: 0 !important;
		padding-left: 0 !important;
		margin-bottom: 4px;
	}
	.history-list {
		display: inline-flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 0 8px;
	}
	.history-row {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 2px 0;
		padding: 0 !important;
		font-size: 8.5pt !important;
		white-space: nowrap;
		strong {
			min-width: 52px;
			text-align: left;
		}
		img {
			width: 14px;
			height: 14px;
			object-fit: contain;
			flex-shrink: 0;
		}
		em {
			opacity: 0.85;
		}
	}
}
</style>
