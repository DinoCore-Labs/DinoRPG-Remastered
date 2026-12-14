<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/components/dinoz/DinozList.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors from 2026-02-09 through 2026-05-27.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<ul>
		<li
			v-for="dinoz in dinozList"
			:key="dinoz.id"
			:class="{
				dead: dinoz.life === 0,
				selected: currentDinozId ? dinoz.id === currentDinozId : dinoz.id === pageId,
				light: true,
				group: getLeaderGroup(dinoz),
				exhausted: dinoz.remaining === 0 && !dinoz.fight
			}"
		>
			<RouterLink :to="`/dinoz/${dinoz.id}`">
				<span class="icon">
					<span class="tinyBar">
						<span class="life" :style="getBarWidth(dinoz.life, dinoz.maxLife)"></span>
					</span>
					<span class="tinyBar">
						<span class="xp" :style="getBarWidth(dinoz.experience, dinoz.maxExperience)"></span>
					</span>
					<div class="icons">
						<img
							v-if="dinoz.leaderId"
							:src="getImgURL('icons', 'small_follow')"
							v-tippy="{
								content: formatContent($t('dinoz.hud.following')),
								theme: 'small'
							}"
							alt="follower"
						/>
						<img
							v-if="dinoz.followers.length > 0"
							:src="getImgURL('icons', 'crown', true)"
							v-tippy="{
								content: formatContent($t('dinoz.hud.followed')),
								theme: 'small'
							}"
							alt="leader"
						/>
						<template v-for="_ in dinoz.remaining" :key="_">
							<img
								:src="getImgURL('icons', `small_hourglass`)"
								v-tippy="{
									content: formatContent($t('dinoz.hud.remainingActions')),
									theme: 'small'
								}"
								alt="actions"
							/>
						</template>
						<img
							v-if="dinoz.experience >= dinoz.maxExperience && dinoz.maxExperience !== 0"
							:src="getImgURL('icons', 'small_lup')"
							v-tippy="{
								content: formatContent($t('levelup.small')),
								theme: 'small'
							}"
							alt="lvlup"
						/>
					</div>
				</span>
				<span class="name">
					<span>{{ dinoz.name }}</span>
				</span>
				<em> {{ $t(`place.name.${getPlaceName(dinoz.placeId, dinoz.displayPlaceId)}`) }} </em>
			</RouterLink>
		</li>
	</ul>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { dinozStore } from '../../store/dinozStore.js';
import { placeList } from '../../constants/place.js';
import type { DinozFiche } from '@dinorpg/core/models/dinoz/dinozFiche.js';
import { getClinicDisplayPlaceKey } from '@dinorpg/core/models/place/clinicPlace.js';
import { orderDinozList } from '@dinorpg/core/utils/dinozUtils.js';
import { DINOZ_STATE } from '@dinorpg/core/models/dinoz/dinozState.js';

export default defineComponent({
	name: 'DinozList',
	props: {
		currentDinozId: { type: Number, required: false }
	},
	data() {
		return {
			dinozStore: dinozStore()
		};
	},
	methods: {
		getBarWidth(actual: number, max: number): string {
			if (actual > max) actual = max;
			const width: number = Math.round((actual / max) * 36);
			return `width : ${width}px`;
		},
		getPlaceName(placeId: number, displayPlaceId?: number): string {
			return getClinicDisplayPlaceKey(
				placeId,
				displayPlaceId,
				placeList.find(place => place.placeId === placeId)?.name ?? ''
			);
		},
		getLeaderGroup(dinoz: DinozFiche) {
			if (!this.currentDinozId) return false;
			const selectedDinoz = this.dinozStore.getDinoz(this.currentDinozId);
			if (!selectedDinoz) return false;
			// Le dinoz est leader
			if (!dinoz.leaderId && selectedDinoz.leaderId === dinoz.id) {
				return true;
			}
			// Le dinoz n'est pas suiveur
			if (!dinoz.leaderId) return false;
			const leader = this.dinozStore.getDinoz(dinoz.leaderId);
			if (!leader) return false;
			// Si le dinoz est follower et que le dinoz courrant est son leader
			if (dinoz.leaderId && leader.id === selectedDinoz.id) {
				return true;
			}
			if (dinoz.followers && dinoz.followers.map(d => d.id).includes(selectedDinoz.id)) {
				return true;
			}
			if (dinoz.id === this.currentDinozId) {
				return true;
			}
			return !!selectedDinoz?.followers.map(d => d.id).includes(dinoz.id);
		}
	},
	computed: {
		dinozList(): Array<DinozFiche> {
			const activeDinoz = (this.dinozStore.getDinozList as Array<DinozFiche>).filter(
				dinoz => dinoz.state !== DINOZ_STATE.frozen && dinoz.state !== DINOZ_STATE.sacrificed
			);
			return orderDinozList(activeDinoz, { keepFollowersAfterLeader: true });
		},
		pageId(): number {
			return parseInt(this.$route.params.id as string);
		}
	}
});
</script>

<style lang="scss" scoped>
ul {
	list-style: none;
	font-size: 0pt;
	line-height: 0pt;
	margin-bottom: 1px;
	padding: 2px;
	border: 1px solid #d69e68;
	li {
		a {
			border: 1px solid #fbdca5;
			padding: 2px;
			display: block;
			font-size: 10pt;
			line-height: 11pt;
			text-decoration: none;
			color: #bc683c;
			cursor: pointer;
			&:hover {
				background-color: rgb(154 64 41);
				color: black;
				em {
					color: black;
				}
			}
			em {
				font-variant: normal;
				font-weight: normal;
				color: #cf8a51;
				font-size: 8pt;
				line-height: 8pt;
				display: block;
				float: left;
				position: relative;
				width: 87px;
			}
			span.name {
				display: flex;
				align-items: center;
				float: left;
				position: relative;
				width: 87px;
				white-space: nowrap;
				overflow: hidden;
				font-weight: bold;
				font-variant: small-caps;
				img {
					width: 10px;
					margin-left: 3px;
				}
			}
			.icon {
				position: relative;
				width: 40px;
				height: 10px;
				font-size: 0pt;
				line-height: 0pt;
				.icons {
					overflow: hidden;
					display: flex;
					gap: 2px;
					margin-top: 4px;
					flex-wrap: wrap-reverse;
					img {
						object-fit: contain;
					}
				}
			}
		}
		&.light {
			a {
				height: 48px;
				.icon {
					float: right;
					.tinyBar {
						margin-top: 4px;
						display: block;
						height: 2px;
						width: 36px;
						border: 1px solid #bc683c;
						background-color: black;
						.life {
							display: block;
							height: 2px;
							background-color: yellow;
						}
						.xp {
							display: block;
							height: 2px;
							background-color: #ff54e4;
						}
					}
				}
			}
			&.dead {
				color: #a52323;
				background-color: #a9a9a9;
				span {
					text-decoration: line-through;
				}
			}
			&.off {
				opacity: 0.3;
			}
			&.selected {
				background-color: #e6b479;
				color: black;
				border-color: black;
				a {
					background-color: #e6b479;
					color: black;
					border-color: black;
				}
				span {
					color: black;
				}
			}
			em {
				width: 90px;
				font-size: 7.5pt;
			}
		}
		&.group {
			background-color: #f2ca8e;
		}
		&.exhausted .tinyBar {
			opacity: 0.5;
		}
	}
}
</style>
