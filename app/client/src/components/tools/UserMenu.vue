<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/components/toolBar/TwinoRightMenu.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors from 2025-11-28 through 2026-07-30.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<Transition name="opacity">
		<div v-show="menuCalled" class="backDrop" @click="close()"></div>
	</Transition>
	<Transition name="slide">
		<div v-show="menuCalled" class="root" :data-tutorial-menu-open="menuCalled ? 'true' : 'false'">
			<div class="player">
				<div class="close">
					<button @click="close" class="burgerClose">
						<svg class="svgIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="MenuIcon">
							<path d="M3 18h18v-2H3zm0-5h18v-2H3zm0-7v2h18V6z"></path>
						</svg>
					</button>
				</div>
				<h2 class="name">{{ uStore.getUserName }}</h2>
			</div>
			<div class="shortCutMenu">
				<div class="shortCuts" @click="closeOnShortcutLinkClick">
					<RouterLink class="link" :to="`/user`" data-tutorial="account">
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="PersonIcon">
							<path
								d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4m0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4"
							></path>
						</svg>
						<span>{{ $t('common.account') }}</span>
					</RouterLink>
					<div
						:class="{
							link: true,
							disabled: !uStore.canUseMessaging
						}"
						class="messageIcon"
						@click="messagerie()"
					>
						<span v-if="mStore.hasUnreadMessages" class="messageBadge">
							<img :src="getImgURL('icons', 'mail_anim', false, true)" alt="" />
							{{ mStore.unreadBadgeLabel }}
						</span>
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="PersonIcon">
							<path
								d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2m0 4-8 5-8-5V6l8 5 8-5z"
							></path>
						</svg>
						<span>{{ $t('topBar.userMenu.messagerie') }}</span>
					</div>
					<RouterLink class="link" to="/ingredients">
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
							<path
								d="M20 2H4c-1 0-2 .9-2 2v3.01c0 .72.43 1.34 1 1.69V20c0 1.1 1.1 2 2 2h14c.9 0 2-.9 2-2V8.7c.57-.35 1-.97 1-1.69V4c0-1.1-1-2-2-2m-5 12H9v-2h6zm5-7H4V4l16-.02z"
							></path>
						</svg>
						<span>{{ $t('common.ingredients') }}</span>
					</RouterLink>
					<RouterLink class="link" to="/inventory">
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
							<path
								d="M20 2H4c-1 0-2 .9-2 2v3.01c0 .72.43 1.34 1 1.69V20c0 1.1 1.1 2 2 2h14c.9 0 2-.9 2-2V8.7c.57-.35 1-.97 1-1.69V4c0-1.1-1-2-2-2m-5 12H9v-2h6zm5-7H4V4l16-.02z"
							></path>
						</svg>
						<span>{{ $t('common.inventory') }}</span>
					</RouterLink>
					<RouterLink
						class="link"
						:to="{
							name: 'RankingPlayers',
							params: { pageLoaded: 1 }
						}"
					>
						<svg
							class="svgLinkIcon"
							focusable="false"
							aria-hidden="true"
							viewBox="0 0 24 24"
							data-testid="MilitaryTechIcon"
						>
							<path
								d="M17 10.43V2H7v8.43c0 .35.18.68.49.86l4.18 2.51-.99 2.34-3.41.29 2.59 2.24L9.07 22 12 20.23 14.93 22l-.78-3.33 2.59-2.24-3.41-.29-.99-2.34 4.18-2.51c.3-.18.48-.5.48-.86m-4 1.8-1 .6-1-.6V3h2z"
							></path>
						</svg>
						<span>{{ $t('topBar.userMenu.ranking') }}</span>
					</RouterLink>
					<a class="link" href="https://gerardufoin.github.io/DinoRPG-Legacy-Paradino/">
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="PersonIcon">
							<path
								d="m18 4 2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4z"
							></path>
						</svg>
						<span>{{ $t('topBar.userMenu.cinema') }}</span>
					</a>
					<RouterLink class="link" to="/news">
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
							<path
								d="m23 12-2.44-2.78.34-3.68-3.61-.82-1.89-3.18L12 3 8.6 1.54 6.71 4.72l-3.61.81.34 3.68L1 12l2.44 2.78-.34 3.69 3.61.82 1.89 3.18L12 21l3.4 1.46 1.89-3.18 3.61-.82-.34-3.68zm-10 5h-2v-2h2zm0-4h-2V7h2z"
							></path>
						</svg>
						<span>{{ $t('topBar.userMenu.news') }}</span>
					</RouterLink>
					<RouterLink class="link" to="/forum">
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24">
							<path
								d="M4 4h16c1.1 0 2 .9 2 2v10c0 1.1-.9 2-2 2H8l-4 4v-4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2zm2 4v2h12V8H6zm0 4v2h8v-2H6z"
							></path>
						</svg>
						<span>{{ $t('topBar.userMenu.forum') }}</span>
					</RouterLink>
					<RouterLink class="link" to="/faq">
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
							<path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4z"></path>
							<path
								d="M20 2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2m-5.99 13c-.59 0-1.05-.47-1.05-1.05 0-.59.47-1.04 1.05-1.04.59 0 1.04.45 1.04 1.04-.01.58-.45 1.05-1.04 1.05m2.5-6.17c-.63.93-1.23 1.21-1.56 1.81-.13.24-.18.4-.18 1.18h-1.52c0-.41-.06-1.08.26-1.65.41-.73 1.18-1.16 1.63-1.8.48-.68.21-1.94-1.14-1.94-.88 0-1.32.67-1.5 1.23l-1.37-.57C11.51 5.96 12.52 5 13.99 5c1.23 0 2.08.56 2.51 1.26.37.61.58 1.73.01 2.57"
							></path>
						</svg>
						<span>{{ $t('topBar.userMenu.faq') }}</span>
					</RouterLink>
					<RouterLink class="link" to="/help">
						<svg class="svgLinkIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
							<path
								d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2m1 17h-2v-2h2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25"
							></path>
						</svg>
						<span>{{ $t('topBar.userMenu.guide') }}</span>
					</RouterLink>
					<RouterLink v-if="uStore.isAdmin" class="link" to="/admin">
						<svg
							class="svgLinkIcon admin"
							focusable="false"
							aria-hidden="true"
							viewBox="0 0 24 24"
							data-testid="InfoIcon"
						>
							<path
								d="m21 5-9-4-9 4v6c0 5.55 3.84 10.74 9 12 2.3-.56 4.33-1.9 5.88-3.71l-3.12-3.12c-1.94 1.29-4.58 1.07-6.29-.64-1.95-1.95-1.95-5.12 0-7.07 1.95-1.95 5.12-1.95 7.07 0 1.71 1.71 1.92 4.35.64 6.29l2.9 2.9C20.29 15.69 21 13.38 21 11z"
							></path>
							<circle cx="12" cy="12" r="3"></circle>
						</svg>
						<span>Admin</span>
					</RouterLink>
					<RouterLink v-if="uStore.isModerator" class="link" to="/moderation">
						<svg
							class="svgLinkIcon admin"
							focusable="false"
							aria-hidden="true"
							viewBox="0 0 24 24"
							data-testid="InfoIcon"
						>
							<path
								d="m21 5-9-4-9 4v6c0 5.55 3.84 10.74 9 12 2.3-.56 4.33-1.9 5.88-3.71l-3.12-3.12c-1.94 1.29-4.58 1.07-6.29-.64-1.95-1.95-1.95-5.12 0-7.07 1.95-1.95 5.12-1.95 7.07 0 1.71 1.71 1.92 4.35.64 6.29l2.9 2.9C20.29 15.69 21 13.38 21 11z"
							></path>
							<circle cx="12" cy="12" r="3"></circle>
						</svg>
						<span>Modération</span>
					</RouterLink>
					<RouterLink class="link" to="/" @click="logOff()">
						<svg
							class="svgLinkIcon logout"
							focusable="false"
							aria-hidden="true"
							viewBox="0 0 24 24"
							data-testid="InfoIcon"
						>
							<path
								d="m17 7-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4z"
							></path>
						</svg>
						<span>{{ $t('topBar.userMenu.disconnect') }}</span>
					</RouterLink>
				</div>
			</div>
			<div class="parameters">
				<span class="title" v-html="formatContent($t('topBar.userMenu.system'))"></span>
				<div class="parameter">
					<svg class="svgIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
						<path
							d="m17 7-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4z"
						></path>
					</svg>
					<span class="param" v-html="formatContent($t('topBar.userMenu.skipLevelAnimation'))"></span>
					<label class="switch">
						<input
							:checked="localStore.getSkipLevelAnimation"
							class="optionCheckbox"
							type="checkbox"
							@change="onSkipLevelAnimationChange"
						/>
						<span class="slider round"></span>
					</label>
				</div>
				<div class="parameter">
					<svg class="svgIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
						<path
							d="m17 7-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4z"
						></path>
					</svg>
					<span class="param" v-html="formatContent($t('topBar.userMenu.skipFightAnimation'))"></span>
					<label class="switch">
						<input
							:checked="localStore.getSkipFightAnimation"
							class="optionCheckbox"
							type="checkbox"
							@change="onSkipFightAnimationChange"
						/>
						<span class="slider round"></span>
					</label>
				</div>
				<div class="parameter">
					<svg class="svgIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
						<path
							d="m17 7-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4z"
						></path>
					</svg>
					<span class="param" v-html="formatContent($t('topBar.userMenu.autoReequipItems'))"></span>
					<label class="switch">
						<input
							:checked="localStore.getAutoReequipItems"
							class="optionCheckbox"
							type="checkbox"
							@change="onAutoReequipItemsChange"
						/>
						<span class="slider round"></span>
					</label>
				</div>
				<div class="parameter">
					<svg class="svgIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
						<path
							d="m17 7-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4z"
						></path>
					</svg>
					<span class="param" v-html="formatContent($t('topBar.userMenu.bypassGatheringGrid'))"></span>
					<label class="switch">
						<input
							:checked="localStore.getBypassGatheringGrid"
							class="optionCheckbox"
							type="checkbox"
							@change="onBypassGatheringGridChange"
						/>
						<span class="slider round"></span>
					</label>
				</div>
				<div class="parameter">
					<svg class="svgIcon" focusable="false" aria-hidden="true" viewBox="0 0 24 24" data-testid="InfoIcon">
						<path
							d="m17 7-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4z"
						></path>
					</svg>
					<span class="param" v-html="formatContent($t('topBar.userMenu.moveDinozDetailsDownMobile'))"></span>
					<label class="switch">
						<input
							:checked="localStore.getMoveDinozDetailsDownMobile"
							class="optionCheckbox"
							type="checkbox"
							@change="onMoveDinozDetailsDownMobileChange"
						/>
						<span class="slider round"></span>
					</label>
				</div>
			</div>
			<div class="notifications" v-if="nStore.notifications.length > 0">
				<div class="section">
					<span class="title">
						<span>{{ $t('notifications.title') }}</span>
					</span>
					<button type="button" @click="cleanAllNotifs">
						{{ $t('notifications.clearAll') }}
					</button>
				</div>
				<div class="notification" v-for="notification in nStore.notifications" :key="notification.id">
					<div class="element">
						<NotificationText :type="notification.type" :text="formatNotificationText(notification)" />
					</div>
					<div class="element notification-actions">
						<a
							v-if="isForumTopicReplyNotification(notification)"
							class="go"
							@click="openForumNotification(notification)"
						>
							{{ $t('notifications.view') }}
						</a>
						<a class="go" @click="cleanNotif(notification.id)">
							{{ $t('notifications.ok') }}
						</a>
					</div>
				</div>
			</div>
		</div>
	</Transition>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import NotificationText from './NotificationText.vue';
import EventBus from '../../events/index.js';
import { userStore } from '../../store/userStore.js';
import { UserService } from '../../services/user.service.js';
import { dinozStore } from '../../store/dinozStore.js';
import eventBus from '../../events/index.js';
import { clearClientSession, startLogoutSession, stopLogoutSession } from '../../utils/clearSession.js';
import { messagingStore } from '../../store/messagingStore.js';
import { localStore } from '../../store/localStore.js';
import type { NotificationItem } from '../../services/notification.service.js';
import { Item, itemList } from '@dinorpg/core/models/items/itemList.js';
import { NotificationType } from '@dinorpg/core/models/notif/notifType.js';
import { notificationStore } from '../../store/notificationStore.js';
import { Reward, rewardList } from '@dinorpg/core/models/rewards/rewardList.js';

interface ForumTopicReplyNotificationContent {
	topicId: number;
	topicTitle: string;
	messageId: number;
	page: number;
	authorName: string;
}

export default defineComponent({
	name: 'UserMenu',
	components: { NotificationText },
	data() {
		return {
			menuCalled: false,
			refreshUser: false,
			uStore: userStore(),
			dStore: dinozStore(),
			mStore: messagingStore(),
			localStore: localStore(),
			nStore: notificationStore(),
			notifications: [] as NotificationItem[]
		};
	},
	methods: {
		async logOff() {
			const userName = this.uStore.getUserName;
			startLogoutSession();
			try {
				clearClientSession();
				await UserService.logout();
			} finally {
				clearClientSession();
				this.menuCalled = false;
				this.$toast.success(this.$t('topBar.userMenu.goodbye', { name: userName }));
				await this.$router.replace({ name: 'HomePage' });
				setTimeout(() => {
					stopLogoutSession();
				}, 1000);
			}
		},
		close() {
			this.menuCalled = false;
		},
		closeOnShortcutLinkClick(event: MouseEvent) {
			const target = event.target as HTMLElement | null;
			if (!target) return;
			const link = target.closest('a.link');
			if (link) {
				this.close();
			}
		},
		async refreshUserSnapshot() {
			if (!this.uStore.isLogged || this.refreshUser) {
				return;
			}
			this.refreshUser = true;
			try {
				const data = await UserService.me({ silent: true });
				this.uStore.setUser(data);
				this.dStore.setDinozList(data.dinoz);
				this.syncMessagingUnreadPolling();
			} catch {
				// On garde l'état actuel du store si /me échoue temporairement.
			} finally {
				this.refreshUser = false;
			}
		},
		async messagerie() {
			if (!this.uStore.canUseMessaging) {
				await this.refreshUserSnapshot();
			}
			if (!this.uStore.canUseMessaging) {
				this.$toast.error(this.$t('modal.messagerie.locked'));
				return;
			}
			this.menuCalled = false;
			eventBus.emit('message', true);
		},
		syncMessagingUnreadPolling() {
			if (this.uStore.isLogged && this.uStore.canUseMessaging) {
				this.mStore.startUnreadPolling();
				return;
			}
			this.mStore.stopUnreadPolling();
			this.mStore.clearUnreadThreads();
		},
		onSkipLevelAnimationChange(event: Event): void {
			const target = event.target as HTMLInputElement | null;
			this.localStore.setSkipLevelAnimation(target?.checked ?? false);
		},
		onSkipFightAnimationChange(event: Event): void {
			const target = event.target as HTMLInputElement | null;
			this.localStore.setSkipFightAnimation(target?.checked ?? false);
		},
		onAutoReequipItemsChange(event: Event): void {
			const target = event.target as HTMLInputElement | null;
			this.localStore.setAutoReequipItems(target?.checked ?? false);
		},
		onBypassGatheringGridChange(event: Event): void {
			const target = event.target as HTMLInputElement;
			this.localStore.setBypassGatheringGrid(target.checked);
		},
		onMoveDinozDetailsDownMobileChange(event: Event): void {
			const target = event.target as HTMLInputElement;
			this.localStore.setMoveDinozDetailsDownMobile(target.checked);
		},
		async fetchNotifications() {
			await this.nStore.refreshNotifications();
		},
		async cleanNotif(id: string) {
			try {
				await this.nStore.deleteNotification(id);
			} catch (e) {
				console.error(e);
			}
		},
		async cleanAllNotifs() {
			try {
				await this.nStore.deleteAllNotifications();
			} catch (e) {
				console.error(e);
			}
		},
		getItemName(itemId: number): string {
			const item = itemList[itemId as Item];
			if (!item) {
				return `Item #${itemId}`;
			}
			const translationKey = `items.name.${item.name}`;
			const translated = this.$t(translationKey);
			// vue-i18n renvoie la clé elle-même si la traduction n'existe pas
			if (translated === translationKey) {
				console.warn(`Missing translation for item: ${item.name} (id: ${itemId})`);
				return item.name; // fallback sur le nom technique
			}
			return translated;
		},
		getEpicRewardName(rewardId: number): string {
			const reward = rewardList[rewardId as Reward];
			if (!reward) {
				return `Reward #${rewardId}`;
			}
			const translationKey = `rewards.name.${reward.name}`;
			const translated = this.$t(translationKey);
			if (translated === translationKey) {
				console.warn(`Missing translation for epic reward: ${reward.name} (id: ${rewardId})`);
				return reward.name;
			}
			return translated;
		},
		formatNotificationText(notification: NotificationItem): string {
			if (notification.type === 'forumTopicReply') {
				const content = this.getForumTopicReplyContent(notification);
				return this.$t('notifications.forumTopicReply', {
					name: content?.authorName ?? '',
					topic: content?.topicTitle ?? ''
				});
			}
			if (notification.type === 'newClanJoinRequest') {
				const content = this.parseContent(notification.content);
				return this.$t('notifications.newClanJoinRequest', { name: content?.playerName || '' });
			}
			if (
				notification.type === 'newReward' ||
				notification.type === 'xmasReward' ||
				notification.type === 'bastilleDayReward'
			) {
				const rewardsList = this.parseContent(notification.content) || [];
				const formattedRewards = rewardsList
					.map((r: any) => {
						if (r.rewardType === 'gold') {
							return `${r.value} or`;
						}
						if (r.rewardType === 'treasureTicket') {
							return `${r.value} :ticket:`;
						}
						if (r.rewardType === 'demonTicket') {
							return `${r.value} :demon_ticket:`;
						}
						if (r.rewardType === 'item') {
							const itemName = this.getItemName(r.value);
							const qty = r.quantity || 1;
							let iconStr = '';
							if (r.value === Item.GOLDEN_NAPODINO) iconStr = ':napo:';
							else if (r.value === Item.CHRISTMAS_TICKET) iconStr = ':xmas_ticket:';
							else if (r.value === Item.TICTAC_TICKET) iconStr = ':tictac_ticket:';
							else if (r.value === Item.CHRISTMAS_EGG) iconStr = ':xmas_egg:';
							else if (r.value === Item.FEROSS_EGG_CHRISTMAS) iconStr = ':feross_xmas_egg:';
							else if (r.value === Item.MAHAMUTI_EGG) iconStr = ':mahamuti_egg:';
							else if (r.value === Item.TRICERAGNON_BABY) iconStr = ':triceragnon_baby:';
							else if (r.value === Item.SMOG_EGG) iconStr = ':smog_egg:';
							else if (r.value === Item.FIRE_CRACKER) iconStr = ':fire_cracker:';
							return iconStr ? `${qty} ${iconStr}` : `${qty} ${itemName}`;
						}
						if (r.rewardType === 'epic') {
							return this.getEpicRewardName(r.value);
						}
						return '';
					})
					.filter(Boolean)
					.map((text: string) => `- ${text}`)
					.join('<br><br>');
				const tKey =
					notification.type === 'xmasReward'
						? 'notifications.xmasReward'
						: notification.type === 'bastilleDayReward'
							? 'notifications.bastilleDayReward'
							: 'notifications.newReward';
				return this.$t(tKey, { rewards: formattedRewards });
			}
			if (notification.type === 'marketOfferWin') {
				const content = this.parseContent(notification.content);
				return this.$t('notifications.marketOfferWin', {
					item: content?.itemName || '',
					price: content?.price || 0
				});
			}
			if (notification.type === 'marketOfferSold') {
				const content = this.parseContent(notification.content);
				return this.$t('notifications.marketOfferSold', { price: content?.price || 0 });
			}
			if (notification.type === 'marketOfferUnsold') {
				return this.$t('notifications.marketOfferUnsold');
			}
			if (notification.type === 'devourerAttacked') {
				return this.$t('notifications.devourerAttacked');
			}
			if (notification.type === 'devourerSeedsGathered') {
				const content = this.parseContent(notification.content);
				return this.$t('notifications.devourerSeedsGathered', { amount: content?.amount || 3 });
			}
			if (notification.type === NotificationType.ELEMENTAL_MASTER_SPHERE) {
				const content = this.parseContent(notification.content);
				const itemId = content?.itemId;
				const item = itemId ? itemList[itemId as Item] : null;
				if (item) {
					return this.$t('notifications.elementalMasterSphere', {
						sphere: `:${item.name}:`
					});
				}
				return this.$t('notifications.elementalMasterSphere', { sphere: '' });
			}
			return '';
		},
		parseContent(content: any) {
			if (typeof content !== 'string') return content;
			try {
				return JSON.parse(content);
			} catch (e) {
				console.error('Failed to parse notification content', e);
				return null;
			}
		},
		isForumTopicReplyNotification(notification: NotificationItem): boolean {
			return notification.type === 'forumTopicReply';
		},
		getForumTopicReplyContent(notification: NotificationItem): ForumTopicReplyNotificationContent | null {
			const content = this.parseContent(notification.content);
			if (!content || typeof content !== 'object') {
				return null;
			}
			const topicId = Number(content.topicId);
			const messageId = Number(content.messageId);
			const page = Number(content.page);
			if (
				!Number.isInteger(topicId) ||
				topicId <= 0 ||
				!Number.isInteger(messageId) ||
				messageId <= 0 ||
				!Number.isInteger(page) ||
				page <= 0
			) {
				return null;
			}
			return {
				topicId,
				messageId,
				page,
				topicTitle: String(content.topicTitle ?? ''),
				authorName: String(content.authorName ?? '')
			};
		},
		async openForumNotification(notification: NotificationItem): Promise<void> {
			const content = this.getForumTopicReplyContent(notification);
			if (!content) {
				return;
			}
			this.menuCalled = false;
			await this.$router.push({
				name: 'ForumTopic',
				params: {
					topicId: content.topicId
				},
				query: {
					page: String(content.page)
				},
				hash: `#forum-message-${content.messageId}`
			});
			await this.cleanNotif(notification.id);
		}
	},
	beforeUnmount() {
		this.mStore.stopUnreadPolling();
	},
	mounted() {
		EventBus.on('userMenu', async e => {
			this.menuCalled = e;
		});
	},
	watch: {
		'uStore.id': {
			immediate: true,
			handler() {
				this.syncMessagingUnreadPolling();
			}
		},
		'uStore.rewards': {
			deep: true,
			handler() {
				this.syncMessagingUnreadPolling();
			}
		},
		menuCalled(val) {
			if (val) {
				this.fetchNotifications();
			}
		}
	}
});
</script>

<style scoped lang="scss">
.parameters {
	display: flex;
	flex-direction: column;
	.title {
		box-sizing: border-box;
		list-style: none;
		color: rgba(255, 255, 255, 0.7);
		font-family: arial, sans-serif;
		font-weight: 500;
		padding: 8px 16px;
		position: sticky;
		top: 0px;
		z-index: 1;
		background-color: rgb(15, 25, 36);
		line-height: inherit;
	}
	.parameter {
		display: flex;
		-moz-box-pack: start;
		justify-content: space-evenly;
		-moz-box-align: center;
		align-items: center;
		position: relative;
		text-decoration: none;
		width: 100%;
		box-sizing: border-box;
		text-align: left;
		padding: 4px 16px;
		.param {
			margin: 0px;
			font-family: arial, sans-serif;
			font-weight: 400;
			font-size: 0.8rem;
			line-height: 1.43;
			width: 202px;
			padding-left: 7px;
			display: block;
		}
		/* The switch - the box around the slider */
		.switch {
			position: relative;
			display: inline-block;
			width: 40px;
			height: 11px;
		}
		/* Hide default HTML checkbox */
		.switch input {
			opacity: 0;
			width: 0;
			height: 0;
		}
		/* The slider */
		.slider {
			position: relative;
			width: 40px;
			height: 15px;
			display: block;
			cursor: pointer;
			top: -20px;
			left: 0;
			right: 0;
			bottom: 0;
			background-color: #ccc;
			transition: 0.4s;
		}
		.slider:before {
			position: absolute;
			content: '';
			height: 20px;
			width: 20px;
			bottom: -3px;
			background-color: white;
			-webkit-transition: 0.4s;
			transition: 0.4s;
		}
		input:checked + .slider {
			background-color: #2196f3;
		}
		input:focus + .slider {
			box-shadow: 0 0 1px #2196f3;
		}
		input:checked + .slider:before {
			-webkit-transform: translateX(26px);
			-ms-transform: translateX(26px);
			transform: translateX(26px);
		}
		/* Rounded sliders */
		.slider.round {
			border-radius: 34px;
		}
		.slider.round:before {
			border-radius: 50%;
		}
	}
}
.indice {
	display: flex;
	flex-flow: wrap;
	-moz-box-pack: center;
	place-content: center;
	-moz-box-align: center;
	align-items: center;
	position: absolute;
	box-sizing: border-box;
	font-family: arial, sans-serif;
	font-weight: 500;
	font-size: 0.9rem;
	min-width: 20px;
	line-height: 1;
	padding: 0px 6px;
	height: 20px;
	border-radius: 10px;
	z-index: 1;
	transition: transform 225ms cubic-bezier(0.4, 0, 0.2, 1);
	background-color: rgb(46, 125, 50);
	color: rgb(255, 255, 255);
	top: 0px;
	right: 0px;
	transform: scale(1) translate(50%, -50%);
	transform-origin: 100% 0% 0px;
}
.notifications {
	display: flex;
	flex-direction: column;
	.section {
		background-color: rgb(15, 25, 36);
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 8px;
		.title {
			box-sizing: border-box;
			list-style: none;
			color: rgba(255, 255, 255, 0.7);
			font-family: arial, sans-serif;
			font-weight: 500;
			padding: 8px 16px;
			position: sticky;
			top: 0px;
			z-index: 1;
			line-height: inherit;
		}
		button {
			display: inline-flex;
			-moz-box-align: center;
			align-items: center;
			-moz-box-pack: center;
			justify-content: center;
			position: relative;
			box-sizing: border-box;
			background-color: transparent;
			outline: 0px;
			border: 0px;
			margin: 0px 12px 0px 0px;
			cursor: pointer;
			user-select: none;
			vertical-align: middle;
			appearance: none;
			text-decoration: none;
			font-family: arial, sans-serif;
			font-weight: 500;
			font-size: 0.75rem;
			line-height: 1.4;
			text-transform: uppercase;
			min-width: auto;
			padding: 2px 6px;
			border-radius: 4px;
			transition:
				background-color 250ms cubic-bezier(0.4, 0, 0.2, 1),
				box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1),
				border-color 250ms cubic-bezier(0.4, 0, 0.2, 1),
				color 250ms cubic-bezier(0.4, 0, 0.2, 1);
			color: rgb(254, 125, 0);
			&:hover {
				text-decoration: none;
				background-color: rgba(219, 191, 149, 0.08);
			}
		}
	}
	.notification {
		transition: box-shadow 300ms cubic-bezier(0.4, 0, 0.2, 1);
		justify-content: space-between;
		gap: 5px;
		border-radius: 5px;
		margin: 0px 16px 8px;
		font-family: arial, sans-serif;
		font-weight: 400;
		line-height: 1.43;
		font-size: 0.8rem;
		background-color: transparent;
		display: flex;
		padding: 6px 12px;
		color: rgb(184, 231, 251);
		border: 1px solid rgb(79, 195, 247);
		box-shadow:
			rgba(0, 0, 0, 0.2) 0px 2px 1px -1px,
			rgba(0, 0, 0, 0.14) 0px 1px 1px 0px,
			rgba(0, 0, 0, 0.12) 0px 1px 3px 0px;
		.element {
			display: flex;
			padding: 8px 0px;
			min-width: 0px;
			overflow: auto;
			max-width: 60%;
			align-items: center;
			.go {
				display: inline-flex;
				-moz-box-align: center;
				align-items: center;
				-moz-box-pack: center;
				justify-content: center;
				position: relative;
				box-sizing: border-box;
				background-color: transparent;
				outline: 0px;
				margin: 0px;
				cursor: pointer;
				user-select: none;
				vertical-align: middle;
				appearance: none;
				text-decoration: none;
				font-family: arial, sans-serif;
				font-weight: 400;
				font-size: 0.8rem;
				line-height: 1.43;
				text-transform: uppercase;
				min-width: 48px;
				padding: 3px 9px;
				border-radius: 4px;
				transition:
					background-color 250ms cubic-bezier(0.4, 0, 0.2, 1),
					box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1),
					border-color 250ms cubic-bezier(0.4, 0, 0.2, 1),
					color 250ms cubic-bezier(0.4, 0, 0.2, 1);
				border: 1px solid rgba(2, 136, 209, 0.5);
				color: rgb(2, 136, 209);
				max-height: 25px;
				&:hover {
					text-decoration: none;
					background-color: rgba(2, 136, 209, 0.04);
					border: 1px solid rgb(2, 136, 209);
				}
			}
		}
	}
	.warning {
		border: 1px solid rgb(255, 183, 77);
		color: rgb(255, 226, 183);
		.element {
			.go {
				border: 1px solid rgba(255, 167, 38, 0.5);
				color: rgb(255, 167, 38);

				&:hover {
					text-decoration: none;
					background-color: rgba(255, 167, 38, 0.08);
					border: 1px solid rgb(255, 167, 38);
				}
			}
		}
	}
	.ban {
		border: 1px solid rgb(255, 77, 77);
		color: rgb(255, 183, 183);
		.element {
			.go {
				border: 1px solid rgba(255, 38, 38, 0.5);
				color: rgb(255, 38, 38);

				&:hover {
					text-decoration: none;
					background-color: rgba(255, 38, 38, 0.08);
					border: 1px solid rgb(255, 38, 38);
				}
			}
		}
	}
}
.shortCutMenu {
	padding: 10px;
	background-color: rgb(29, 32, 40);
	.shortCuts {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		.link {
			position: relative;
			display: flex;
			flex-direction: column;
			-moz-box-pack: center;
			justify-content: center;
			-moz-box-align: center;
			align-items: center;
			height: auto;
			color: rgb(108, 113, 136);
			border-radius: 3px;
			text-decoration: none;
			cursor: pointer;
			width: calc((100% - 20px) / 3);
			span {
				margin: 0px;
				font-family: arial, sans-serif;
				font-weight: 400;
				font-size: 0.8rem;
				line-height: 1.66;
				text-align: center;
			}
			.svgLinkIcon {
				user-select: none;
				width: 1em;
				height: 1em;
				display: inline-block;
				fill: currentcolor;
				flex-shrink: 0;
				transition: fill 200ms cubic-bezier(0.4, 0, 0.2, 1);
				font-size: 2rem;
				color: rgb(254, 125, 0);
			}
			.admin {
				fill: currentcolor;
				color: rgb(2, 136, 209);
			}
			.logout {
				fill: currentcolor;
				color: rgb(211, 47, 47);
			}
			&:hover {
				color: rgb(255, 255, 255);
				background-color: rgb(254, 125, 0);
				box-shadow: rgb(189, 61, 0) 0px 0px 8px;
				svg {
					color: rgb(255, 255, 255);
				}
			}
			&.disabled {
				opacity: 0.45;
				cursor: not-allowed;
				pointer-events: auto;
				&:hover {
					color: rgb(108, 113, 136);
					background-color: transparent;
					box-shadow: none;
					svg {
						color: rgb(254, 125, 0);
					}
				}
			}
		}
	}
}
.messageIcon {
	position: relative;
}
.messageBadge {
	display: flex;
	align-items: center;
	gap: 3px;
	position: absolute;
	top: -10px;
	right: 10px;
	background: red;
	color: white;
	font-size: 11.5px !important;
	font-weight: bold;
	border-radius: 50%;
	padding: 3px 6px;
	text-align: center;
}
.svgIcon {
	user-select: none;
	width: 1em;
	height: 1em;
	display: inline-block;
	fill: currentcolor;
	flex-shrink: 0;
	transition: fill 200ms cubic-bezier(0.4, 0, 0.2, 1);
	font-size: 1.2rem;
}
.name {
	margin: 0px;
	font-size: 25px;
	letter-spacing: -0.24px;
	font-family: arial, sans-serif;
	line-height: 1.2;
	text-align: right;
	background-color: rgb(254, 125, 0);
	-moz-box-flex: 1;
	flex-grow: 1;
	padding-left: 20px;
	padding-right: 20px;
}
.burgerClose {
	position: relative;
	box-sizing: border-box;
	background-color: transparent;
	outline: 0px;
	border: 0px;
	margin: 0px;
	cursor: pointer;
	user-select: none;
	appearance: none;
	text-decoration: none;
	flex: 0 0 auto;
	overflow: visible;
	transition: background-color 150ms cubic-bezier(0.4, 0, 0.2, 1);
	color: rgb(255, 255, 255);
}
.close {
	display: flex;
	-moz-box-align: center;
	align-items: center;
	background-color: rgb(254, 181, 0);
}
.player {
	display: flex;
	-moz-box-align: stretch;
	align-items: stretch;
	color: rgb(255, 255, 255);
}
.root {
	box-shadow:
		rgba(0, 0, 0, 0.2) 0px 8px 10px -5px,
		rgba(0, 0, 0, 0.14) 0px 16px 24px 2px,
		rgba(0, 0, 0, 0.12) 0px 6px 30px 5px;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	height: 100%;
	flex: 1 0 auto;
	z-index: 1200;
	position: fixed;
	top: 0px;
	outline: 0px;
	right: 0px;
	width: 320px;
	background-color: rgb(17, 19, 23);
	color: rgb(183, 185, 198);
	background-image: none;
}
.backDrop {
	position: fixed;
	display: flex;
	-moz-box-align: center;
	align-items: center;
	-moz-box-pack: center;
	justify-content: center;
	inset: 0px;
	background-color: rgba(0, 0, 0, 0.5);
	z-index: 5;
	opacity: 1;
}
.slide-enter-active,
.slide-leave-active {
	transition: all 0.5s ease;
}
.slide-enter-from,
.slide-leave-to {
	transform: translateX(100%);
}
.slide-enter-to,
.slide-leave-from {
	transform: translateX(0);
}
.opacity-enter-active {
	transition: all 0.3s ease-out;
}
.opacity-enter-from,
.opacity-leave-to {
	opacity: 0;
}
.opacity-enter-to,
.opacity-leave-from {
	opacity: 1;
}
</style>
