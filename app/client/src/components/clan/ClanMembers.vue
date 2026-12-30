<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/components/clans/ClanMembers.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors from 2026-06-13 through 2026-06-29.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="wrapper">
		<div class="requests-container" v-if="joinRequestsList && joinRequestsList.length > 0 && selfMember">
			<table class="request-table">
				<colgroup>
					<col class="request-date" />
					<col class="request-user" />
					<col class="request-action" />
					<col class="request-action" />
				</colgroup>
				<tbody>
					<tr>
						<th colspan="4">
							<span>{{ $t('clan.members.request.title') }}</span>
						</th>
					</tr>
					<tr>
						<td colspan="4" v-if="clanMembersList.length >= maxMembers">
							{{ $t('clan.members.request.maximum') }}
						</td>
					</tr>
					<tr v-for="request in joinRequestsList" :key="request.id" :class="(request.id + 1) % 2 === 0 ? 'even' : ''">
						<td>
							{{ new Date(request.date).toLocaleString('fr-FR', { timeZone: 'GMT' }) }}
						</td>
						<td>
							<DZUser :user="request.user" />
						</td>
						<td>
							<DZButton
								v-if="hasAcceptAndDenyRequestsRight && clanMembersList.length < maxMembers"
								class="accept request-button"
								size="small"
								:aria-label="$t('clan.members.request.accept')"
								:title="$t('clan.members.request.accept')"
								@click="acceptRequest(request.id)"
							>
								<span class="request-desktop">
									<img :src="getImgURL('icons', 'small_follow')" alt="" />
									{{ $t('clan.members.request.accept') }}
								</span>
								<span class="request-mobile" aria-hidden="true"> ✓ </span>
							</DZButton>
						</td>
						<td>
							<DZButton
								v-if="hasAcceptAndDenyRequestsRight"
								class="deny request-button"
								:aria-label="$t('clan.members.request.deny')"
								:title="$t('clan.members.request.deny')"
								@click="denyRequest(request.id)"
							>
								<span class="request-desktop">
									<img :src="getImgURL('icons', 'small_delete')" alt="" />
									{{ $t('clan.members.request.deny') }}
								</span>
								<span class="request-mobile" aria-hidden="true"> ✕ </span>
							</DZButton>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
		<table>
			<tbody>
				<tr>
					<th class="name">{{ $t('common.name') }}</th>
					<th class="donations">{{ $t('clan.members.th.donation') }}</th>
					<th class="piglous" v-if="hasActiveEvent">{{ $t('clan.members.th.piglous') }}</th>
					<th class="stats" v-if="selfMember">{{ $t('clan.members.th.stats') }}</th>
					<th class="actions" v-if="selfMember">{{ $t('common.actions') }}</th>
				</tr>
				<tr v-for="member in clanMembersList" :key="member.id" :class="(member.id + 1) % 2 === 0 ? 'even' : ''">
					<td class="name-column">
						<div class="name-container">
							<div class="name"><DZUser :user="member.user" :leader="!!member.user.leaderOf?.id" /></div>
							<div class="nickname">{{ member.nickname }}</div>
						</div>
					</td>
					<td class="donations other">
						{{ moneyLint(member.donation) }}
						<img
							:src="getImgURL('icons', 'small_gold')"
							alt="gold"
							v-tippy="{
								content: formatContent($t('common.treasureValue')),
								theme: 'small'
							}"
						/>
					</td>
					<td class="piglous other" v-if="hasActiveEvent">
						<span v-if="member.user?.userEventTrackings?.[0]">
							{{ member.user.userEventTrackings[0].total }}
							<span style="font-size: 0.8em; opacity: 0.8" v-tippy="{ content: 'Aujourd\'hui', theme: 'small' }"
								>(+{{ member.user.userEventTrackings[0].daily }})</span
							>
						</span>
						<span v-else>0</span>
					</td>
					<td class="stats other" v-if="selfMember">
						<img
							:src="getImgURL('icons', 'small_hourglass')"
							alt="lastLogin"
							v-tippy="{
								content: getLastLoginTooltip(member.user?.lastLogin),
								theme: 'small'
							}"
						/>
					</td>
					<td class="actions other" v-if="selfMember">
						<div class="buttons">
							<img
								:src="getImgURL('icons', 'edit')"
								alt="edit"
								v-if="hasEditRight && !member.user?.leaderOf?.id && member.user.id !== userStore.id"
								@click="goToMemberEdit(member.id)"
								v-tippy="{
									content: $t('clan.members.action.edit'),
									theme: 'small'
								}"
							/>
							<img
								:src="getImgURL('icons', 'small_delete')"
								alt="exclude"
								v-if="hasExcludeRight && !member.user?.leaderOf?.id && member.user.id !== userStore.id"
								@click="excludeMember(member.id)"
								v-tippy="{
									content: $t('clan.members.action.exclude'),
									theme: 'small'
								}"
							/>
						</div>
					</td>
				</tr>
			</tbody>
		</table>
		<a class="button" @click="leaveClan()" v-if="selfMember && !selfMember?.user?.leaderOf?.id">
			{{ $t('clan.members.action.leave') }}
		</a>
	</div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';

import { CLAN_MAX_MEMBERS_AMOUNT } from '@dinorpg/core/models/clan/constants.js';
import type { JoinRequestListResponse } from '@dinorpg/core/models/clan/clanJoinRequest.js';
import type { ClanMember } from '@dinorpg/core/models/clan/clanMember.js';
import { ClanMemberRight } from '@dinorpg/core/models/enums/ClanMemberRight.js';
import { ClanService } from '../../services/clan.service.js';
import { userStore } from '../../store/userStore.js';
import { errorHandler } from '../../utils/errorHandler.js';
import { beautifulNumber } from '../../utils/beautifulNumber.js';
import { gameConfigStore } from '../../store/gameConfigStore.js';
import DZButton from '../utils/DZButton.vue';
import DZUser from '../utils/DZUser.vue';

export default defineComponent({
	name: 'ClanMembers',
	components: { DZUser, DZButton },
	data() {
		return {
			clanMembersList: [] as ClanMember[],
			joinRequestsList: [] as JoinRequestListResponse,
			userStore: userStore(),
			hasEditRight: false as boolean,
			hasExcludeRight: false as boolean,
			hasAcceptAndDenyRequestsRight: false as boolean,
			selfMember: undefined as ClanMember | undefined,
			maxMembers: CLAN_MAX_MEMBERS_AMOUNT
		};
	},
	computed: {
		hasActiveEvent(): boolean {
			return gameConfigStore().activeEvents.length > 0;
		}
	},
	methods: {
		moneyLint(quantity: number): string {
			return beautifulNumber(quantity);
		},
		goToMemberEdit(_id: number): void {
			this.$router.push({ name: 'ClanMemberEdit', params: { memberId: _id } });
		},
		getHasRight(right: ClanMemberRight) {
			const member = this.clanMembersList.find(m => m.user.id === this.userStore.id);
			if (!member) {
				return false;
			}
			return (
				member.clan.id === +this.$route.params.id &&
				(member.rights.includes(ClanMemberRight[right]) || member.user.leaderOf?.id === +this.$route.params.id)
			);
		},
		dateToString(date: Date | string) {
			return new Date(date).toLocaleString('fr-FR', { timeZone: 'GMT' });
		},
		getLastLoginTooltip(lastLogin: Date | string | null | undefined): string {
			if (!lastLogin) {
				return this.$t('clan.members.stat.last_login_never');
			}
			const loginDate = new Date(lastLogin);
			if (isNaN(loginDate.getTime())) {
				return this.$t('clan.members.stat.last_login_never');
			}
			const now = new Date();
			const msPerDay = 1000 * 60 * 60 * 24;
			const utcNow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
			const utcLogin = Date.UTC(loginDate.getUTCFullYear(), loginDate.getUTCMonth(), loginDate.getUTCDate());
			const diffDays = Math.max(0, Math.floor((utcNow - utcLogin) / msPerDay));

			if (diffDays === 0) {
				return this.$t('clan.members.stat.last_login_today');
			}
			if (diffDays === 1) {
				return this.$t('clan.members.stat.last_login_one_day');
			}
			return this.$t('clan.members.stat.last_login_days', { count: diffDays });
		},
		async getClanMembersList(): Promise<void> {
			try {
				this.clanMembersList = await ClanService.getClanMembersList(Number(this.$route.params.id));
			} catch (err) {
				errorHandler.handle(err, this.$toast);
				return;
			}
		},
		async getJoinRequestsList(): Promise<void> {
			try {
				this.joinRequestsList = await ClanService.getJoinRequestslist(Number(this.$route.params.id));
			} catch (err) {
				errorHandler.handle(err, this.$toast);
				return;
			}
		},
		async acceptRequest(id: number): Promise<void> {
			if (gameConfigStore().isEventLockActive) {
				this.$toast.open({ message: this.$t('toast.eventLock'), type: 'error' });
				return;
			}
			try {
				const newMember = await ClanService.acceptJoinClanRequest(id);
				this.addClanMember(newMember);
				this.removeRequest(id);
			} catch (err) {
				errorHandler.handle(err, this.$toast);
				return;
			}
		},
		async denyRequest(id: number): Promise<void> {
			try {
				await ClanService.denyJoinClanRequest(id);
				this.removeRequest(id);
			} catch (err) {
				errorHandler.handle(err, this.$toast);
				return;
			}
		},
		async excludeMember(id: number): Promise<void> {
			const res: boolean = await this.$confirm({
				message: this.$t('popup.confirm'),
				header: this.$t('popup.attention'),
				acceptLabel: this.$t('popup.accept'),
				rejectLabel: this.$t('popup.reject'),
				icon: 'pi pi-trash'
			});
			if (res) {
				try {
					await ClanService.excludeClanMember(Number(this.$route.params.id), id);
					this.removeMemberFromClan(id);
					// There's a spot available, refresh the join list.
					await this.getJoinRequestsList();
				} catch (err) {
					errorHandler.handle(err, this.$toast);
					return;
				}
			}
		},
		async leaveClan() {
			const res: boolean = await this.$confirm({
				message: this.$t('popup.confirm'),
				header: this.$t('popup.attention'),
				acceptLabel: this.$t('popup.accept'),
				rejectLabel: this.$t('popup.reject'),
				icon: 'pi pi-trash'
			});
			if (res) {
				try {
					await ClanService.leaveClanSelf();
					this.userStore.setClanId(null);

					this.$router.push({ name: 'Clan', params: { id: Number(this.$route.params.id) } });
				} catch (err) {
					errorHandler.handle(err, this.$toast);
					return;
				}
			}
		},
		removeMemberFromClan(memberId: number) {
			this.clanMembersList = this.clanMembersList.filter(member => member.id !== memberId);
		},
		removeRequest(requestId: number) {
			this.joinRequestsList = this.joinRequestsList.filter(request => request.id !== requestId);
		},
		addClanMember(member: ClanMember) {
			this.clanMembersList.push(member);
		}
	},
	async mounted(): Promise<void> {
		await this.getClanMembersList();
		this.hasEditRight = this.getHasRight(ClanMemberRight.MEMBER_EDIT);
		this.hasExcludeRight = this.getHasRight(ClanMemberRight.MEMBER_EXCLUDE);
		this.hasAcceptAndDenyRequestsRight = this.getHasRight(ClanMemberRight.MEMBER_ACCEPT_AND_DENY_REQUESTS);
		this.selfMember = this.clanMembersList.find(member => member.user.id === this.userStore.id);
		await this.getJoinRequestsList();
	}
});
</script>

<style lang="scss" scoped>
.wrapper {
	margin: 5px;
	width: auto;
	table {
		width: 100%;
		table-layout: fixed;
		margin-top: 10px;
		margin-bottom: 5px;
		margin-bottom: 10px;
		border: 2px solid #f3d6b1;
		background-color: #ecbd84;
		border-collapse: separate;
		border-spacing: 1px;
		tr {
			display: table-row;
			th {
				font-size: 8pt;
				letter-spacing: 0pt;
				text-shadow: 1px 1px 0px #356847;
				padding-left: 4px;
				padding-right: 4px;
				height: 41px;
				vertical-align: middle;
				color: #fffdba;
				text-transform: uppercase;
				font-weight: bold;
				letter-spacing: 1pt;
				text-align: left;
				white-space: nowrap;
				border: 1px solid #356847;
				background-color: #c64e36;
				background-image: url('../../assets/background/table_header.webp');
				background-position: left bottom;
				max-width: 222px;
				&.name {
					width: 30%;
				}
				&.donations {
					width: 8%;
				}
				&.stats {
					width: 8%;
				}
				&.piglous {
					width: 12%;
				}
				&.actions {
					width: 12%;
				}
			}
			td {
				font-size: 9pt;
				padding-right: 5px;
				padding-top: 1px;
				padding-bottom: 1px;
				color: #710;
				background-color: #f3ca92;
				border: 1px solid #c88f44;
				&.name-column {
					background-image: url('../../assets/background/table_cell.webp');
					background-position: 0px 0px;
					padding-left: 1.2em;
					&:hover {
						color: white;
						border-color: #9a4029;
						cursor: pointer;
					}
					.name-container {
						display: flex;
						align-items: baseline;
						gap: 8px;
						.nickname {
							font-style: italic;
							color: #a07031;
							font-size: 10px;
						}
					}
				}
				&.other {
					padding-left: 1em;
					background-image: url('../../assets/background/table_cell.webp');
					background-position: -10px 0px;
					max-width: 4px;
					text-align: right;
				}
				&.actions {
					.buttons {
						display: flex;
						flex-wrap: wrap;
						align-items: center;
						gap: 4px;

						img {
							cursor: pointer;
						}
					}
				}
			}
			&.even {
				td.name {
					background-image: url('../../assets/background/table_cell_even.webp');
					background-position: 0px 0px;
				}
				td.other {
					background-image: url('../../assets/background/table_cell_even.webp');
					background-position: -10px 0px;
				}
			}
		}
	}
}
.requests-container {
	width: 100%;
	display: flex;
	flex-direction: column;
	gap: 4px;
	container-type: inline-size;
	.request-table {
		.request-date,
		.request-user {
			width: 20%;
		}
		.request-action {
			width: 30%;
		}
		.request-mobile {
			display: none;
		}
		.request-desktop {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 4px;
		}
		tr {
			td {
				padding: 4px 8px;
				text-align: center;
				background-image: url('../../assets/background/table_cell_even.webp');
				background-position: -10px 0px;
				&:first-child {
					background-position: 0px 0px;
				}
			}
		}
	}
}

// Compact controls when the available space is too narrow.
@container (max-width: 560px) {
	.requests-container .request-table {
		.request-date,
		.request-user {
			width: auto;
		}
		.request-action {
			width: 42px;
		}
		tr td {
			padding: 2px 1px;
			vertical-align: middle;
			overflow-wrap: anywhere;
		}
		.request-desktop {
			display: none;
		}
		.request-mobile {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			font-family: Arial, sans-serif;
			font-size: 18px;
			font-weight: bold;
			line-height: 1;
			color: #fff3ad;
			text-shadow: 1px 1px 1px #57230d;
		}
		.request-button,
		.request-button:hover {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			box-sizing: border-box;
			width: 38px;
			height: 38px;
			min-width: 0;
			margin: 0;
			padding: 0;
			border-radius: 5px;
			cursor: pointer;
			touch-action: manipulation;
			box-shadow:
				inset 0 1px 0 #ffffff66,
				0 2px 2px #71300c55;
		}
		.request-button.accept {
			background: linear-gradient(to bottom, #9bc943, #659622);
			border: 2px solid #456a17;
		}
		.request-button.deny {
			background: linear-gradient(to bottom, #ec7044, #b93619);
			border: 2px solid #8e2c13;
		}
		.request-button:active {
			transform: translateY(1px);
			filter: brightness(0.9);
		}
		.request-button:focus-visible {
			outline: 2px solid #71300c;
			outline-offset: 2px;
		}
	}
}
</style>
