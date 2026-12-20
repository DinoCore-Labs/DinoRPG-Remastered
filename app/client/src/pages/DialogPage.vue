<template>
	<TitleHeader :title="pageTitle" header="PNJ :" :subHeader="npcName" />
	<div class="wrapper">
		<div class="box">
			<p class="name">{{ npcName }} :</p>
			<div class="content">
				<span v-if="dialogState" class="dialog" v-html="renderDialogText(dialogState.text)" />
				<div class="portrait">
					<AnimatedNPC v-if="swfName" :NPC="swfName" :flashvars="npcFlashvars" />
					<DZButton :disabled="loading" @click="stop">
						{{ leaveButtonLabel }}
					</DZButton>
				</div>
			</div>
		</div>
		<div class="footer"></div>
		<ul v-if="loaded && dialogState && dialogState.links.length > 0" id="answer">
			<li v-for="choice in dialogState.links" :key="choice.id">
				<a v-html="renderDialogText(choice.text)" @click.prevent="chooseStep(choice.id, choice.confirm)" />
			</li>
		</ul>
		<p v-if="dialogState?.actions.url" class="extra-action">
			<a :href="dialogState.actions.url" target="_blank" rel="noopener">
				{{ $t('npc.openLink') }}
			</a>
		</p>
	</div>
</template>

<script setup lang="ts">
import type { DialogPhaseResponse } from '@dinorpg/core/models/dialogs/dialogResponse.js';
import { isAxiosError } from 'axios';
import { computed, getCurrentInstance, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';

import AnimatedNPC from '../components/common/AnimatedNPC.vue';
import DZButton from '../components/utils/DZButton.vue';
import TitleHeader from '../components/utils/TitleHeader.vue';
import { DialogService } from '../services/dialog.service.js';
import { FightService, UserService } from '../services';
import { MissionService } from '../services/mission.service.js';
import { notificationStore } from '../store/notificationStore.js';
import { sessionStore } from '../store/sessionStore';
import { userStore } from '../store/userStore';
import { useTutorialStore } from '../store/tutorialStore';
import { localStore as useLocalStore } from '../store/localStore';
import { errorHandler } from '../utils/errorHandler.js';

const route = useRoute();
const router = useRouter();
const { t, te } = useI18n();
const toast = getCurrentInstance()!.appContext.config.globalProperties.$toast;

const dialogState = ref<DialogPhaseResponse | null>(null);
const loaded = ref(false);
const loading = ref(false);
const missionCompleted = ref(false);

const sStore = sessionStore();
const uStore = userStore();
const tutorialStore = useTutorialStore();
const lStore = useLocalStore();
const nStore = notificationStore();

const dinozId = computed(() => Number(route.params.id));
const dialogId = computed(() => String(route.params.dialogId));
const phaseId = computed(() => (typeof route.query.phaseId === 'string' ? route.query.phaseId : undefined));

const isMissionDialog = computed(() => route.query.missionAction === '1');
const isInlineMissionDialog = computed(
	() => dialogId.value === '__mission__' && typeof route.query.missionTextKey === 'string'
);

const missionTextKey = computed(() =>
	typeof route.query.missionTextKey === 'string' ? route.query.missionTextKey : ''
);

const missionGfx = computed(() =>
	typeof route.query.missionGfx === 'string' && route.query.missionGfx.length > 0 ? route.query.missionGfx : ''
);

const missionBackground = computed(() =>
	typeof route.query.missionBackground === 'string' ? route.query.missionBackground : '1'
);

const missionNpcNameKey = computed(() =>
	typeof route.query.missionNpcNameKey === 'string' ? route.query.missionNpcNameKey : ''
);

const isTerminalPhase = computed(() => {
	const phase = dialogState.value;

	if (!phase) return false;
	if (phase.actions.startFight) return false;
	if (phase.actions.missionsGroup) return false;
	if (phase.actions.popup) return false;

	return phase.links.length === 0;
});

const leaveButtonLabel = computed(() =>
	isMissionDialog.value && isTerminalPhase.value ? t('button.continue') : t('npc.leave')
);

const swfName = computed(() => dialogState.value?.pnj.gfx ?? null);

const npcFlashvars = computed(() => {
	const phase = dialogState.value;
	if (!phase) {
		return '';
	}
	return new URLSearchParams({
		frame: phase.pnj.frame ?? 'speak',
		background: phase.pnj.background ?? '1'
	}).toString();
});

const npcName = computed(() => translateText(dialogState.value?.name ?? ''));
const pageTitle = computed(() => (npcName.value ? `PNJ - ${npcName.value}` : 'PNJ'));

function translateText(value?: string): string {
	const text = value ?? '';
	return te(text) ? t(text).toString() : text;
}

function renderDialogText(text?: string): string {
	return translateText(text).replace(/\n/g, '<br>');
}

function buildInlineMissionDialogState(): DialogPhaseResponse {
	return {
		dialogId: '__mission__',
		phaseId: '__mission__',
		name: missionNpcNameKey.value,
		text: missionTextKey.value,
		fast: false,
		pnj: {
			image: false,
			gfx: missionGfx.value,
			frame: 'speak',
			background: missionBackground.value
		},
		links: [],
		actions: {
			startFight: undefined,
			missionsGroup: undefined,
			popup: undefined,
			url: undefined,
			statusKey: undefined,
			elementalMasterSphere: undefined
		}
	};
}

async function navigateBackToDinoz() {
	const returnDinozId = (route.query.returnTo as string | undefined) ?? String(dinozId.value);
	await router.replace({
		name: 'DinozPage',
		params: { id: returnDinozId }
	});
}

async function completeMissionIfNeeded() {
	if (!isMissionDialog.value || !isTerminalPhase.value || missionCompleted.value) {
		return;
	}
	await MissionService.completeAction(dinozId.value);
	missionCompleted.value = true;
}

async function handlePhaseActions(phase: DialogPhaseResponse) {
	if (phase.actions.startFight) {
		const fight = await FightService.processDialogFight(
			dinozId.value,
			phase.dialogId,
			phase.phaseId,
			lStore.getAutoReequipItems
		);
		sStore.setFightResult(fight);
		// Use replace instead of push so DialogPage is not kept in browser history.
		// This prevents Cmd+Left (Mac back) from re-opening the NPC dialog after a combat.
		await router.replace({
			name: 'FightPage',
			params: { dinozId: String(dinozId.value) },
			query: route.query.returnTo ? { returnTo: String(route.query.returnTo) } : undefined
		});
		return;
	}
	if (phase.actions.elementalMasterSphere) {
		void nStore.refreshNotifications();
	}
	if (phase.actions.missionsGroup) {
		await router.push({
			name: 'DinozMissions',
			params: {
				id: String(dinozId.value),
				group: phase.actions.missionsGroup
			}
		});
		return;
	}
}

async function handleDialogError(err: unknown) {
	errorHandler.handle(err, toast);
	if (isAxiosError(err) && err.response?.status === 403 && err.response.data?.code === 'dialogNotAvailable') {
		await navigateBackToDinoz();
	}
}

async function loadDialog() {
	const path = route.path;
	if (!Number.isFinite(dinozId.value) || dinozId.value <= 0) {
		dialogState.value = null;
		loaded.value = false;
		errorHandler.handle(new Error('Dialogue invalide'), toast);
		return;
	}
	loading.value = true;
	loaded.value = false;
	dialogState.value = null;
	missionCompleted.value = false;
	try {
		if (isInlineMissionDialog.value) {
			dialogState.value = buildInlineMissionDialogState();
			loaded.value = true;
			return;
		}
		if (!dialogId.value) {
			throw new Error('Dialogue invalide');
		}
		const phase = phaseId.value
			? await DialogService.resumeDialog(dinozId.value, dialogId.value, phaseId.value)
			: await DialogService.startDialog(dinozId.value, dialogId.value);
		if (route.path !== path) return;
		dialogState.value = phase;
		loaded.value = true;
		/*
		 * Un retour fight_win peut avoir fait progresser
		 * intro, et donc validé pub / baobob.
		 */
		if (phaseId.value) {
			await refreshTutorialState();
		}
		if (route.path === path) {
			await handlePhaseActions(phase);
		}
	} catch (err) {
		if (route.path === path) await handleDialogError(err);
	} finally {
		if (route.path === path) loading.value = false;
	}
}

async function refreshTutorialState(): Promise<void> {
	try {
		await tutorialStore.load();
	} catch (err) {
		console.error('[tutorial] Failed to refresh tutorial after dialog', err);
	}
}

async function chooseStep(linkId: string, confirmChoice: boolean) {
	const path = route.path;
	if (!dialogState.value || loading.value) {
		return;
	}
	if (confirmChoice && !window.confirm('Confirmer cette action ?')) {
		return;
	}
	loading.value = true;
	try {
		const phase = await DialogService.selectDialogLink(
			dinozId.value,
			dialogState.value.dialogId,
			linkId,
			dialogState.value.phaseId
		);
		if (route.path !== path) return;
		dialogState.value = phase;
		/*
		 * Le dialogue peut avoir modifié la progression
		 * du tutoriel côté serveur.
		 */
		await refreshTutorialState();
		if (route.path === path) {
			await handlePhaseActions(phase);
		}
	} catch (err) {
		if (route.path === path) await handleDialogError(err);
	} finally {
		if (route.path === path) loading.value = false;
	}
}

async function refreshUserData(): Promise<void> {
	const user = await UserService.me();
	uStore.setUser(user);
}

async function stop() {
	loading.value = true;
	try {
		await completeMissionIfNeeded();
		await refreshUserData();
		await navigateBackToDinoz();
	} catch (err) {
		errorHandler.handle(err, toast);
	} finally {
		loading.value = false;
	}
}

watch(
	() => [
		route.params.id,
		route.params.dialogId,
		route.query.phaseId,
		route.query.missionTextKey,
		route.query.missionNameKey,
		route.query.missionNpcNameKey,
		route.query.missionGfx,
		route.query.missionBackground
	],
	() => {
		void loadDialog();
	},
	{ immediate: true }
);
</script>

<style lang="scss" scoped>
.wrapper {
	width: 95%;
	align-self: center;
}
.box {
	cursor: pointer;
	background:
		url('../assets/background/dialog_top_left.webp'), url('../assets/background/dialog_top_right.webp'),
		url('../assets/background/dialog_top_center.webp'), url('../assets/background/dialog_footer_left.webp'),
		url('../assets/background/dialog_footer_right.webp'), url('../assets/background/dialog_footer_center.webp'),
		url('../assets/background/dialog_center_left.webp'), url('../assets/background/dialog_center_right.webp'),
		url('../assets/background/dialog_center_center.webp');
	background-position-x: left, right, center, left, right, center, left, right, center;
	background-position-y: top, top, top, bottom, bottom, bottom, 40px, 40px, 40px;
	background-repeat: no-repeat, no-repeat, repeat-x, no-repeat, no-repeat, repeat-x, repeat-y, repeat-y, repeat;
	padding-right: 5px;
	padding-left: 5px;
	.name {
		margin-left: 15px;
		padding-top: 15px;
		font-variant: small-caps;
		font-weight: bold;
		font-size: 10pt;
		color: #693118;
	}
	.content {
		min-height: 148px;
		padding: 1px;
		background-repeat: no-repeat;
		background-position: bottom left;
		overflow: hidden;
		display: flex;
		justify-content: space-between;
		gap: 15px;
		.portrait {
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: 5px;
			width: fit-content;
		}
		.dialog {
			width: fit-content;
			float: left;
			position: relative;
			margin-bottom: 10px;
			margin-left: 10px;
			color: #fff3b3;
			font-size: 10pt;
			font-style: italic;
			overflow: hidden;
		}
	}
}
#answer {
	list-style: none;
	padding-top: 5px;
	padding-bottom: 5px;
	background-color: #9a4029;
	border: 1px solid white;
	outline: 1px solid black;
	li a {
		display: block;
		padding-left: 20px;
		color: #fdd58a;
		font-family: Verdana, sans-serif;
		text-decoration: none;
		font-size: 10pt;
		line-height: 12pt;
		background-image: url('../assets/button/dot.webp');
		background-position: 13px 8px;
		background-repeat: no-repeat;
		border-radius: 0;
		cursor: pointer;
		font-variant: small-caps;
		&:first-letter {
			font-size: 115%;
		}
		&:hover {
			color: #9a4029;
			background-color: #fdd58a;
		}
	}
}
.extra-action {
	margin-top: 10px;
}
</style>
