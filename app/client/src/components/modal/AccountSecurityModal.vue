<template>
	<dialog
		ref="dialog"
		class="account-security-modal"
		aria-labelledby="accountSecurityTitle"
		@cancel.prevent="closeModal"
	>
		<section class="securityPanel">
			<h3 id="accountSecurityTitle">
				{{ $t('accountSecurity.title') }}
			</h3>
			<template v-if="security">
				<p v-if="security.email">
					<strong> {{ $t('accountSecurity.email') }} : </strong>
					{{ security.email }}
					<span class="verified">
						{{ $t('accountSecurity.verified') }}
					</span>
				</p>
				<p v-else>
					{{ $t('accountSecurity.noEmail') }}
				</p>
				<p v-if="security.pendingEmail">
					{{ $t('accountSecurity.pending') }} :
					{{ security.pendingEmail }}
				</p>
				<form v-if="security.enabled" @submit.prevent="requestVerification">
					<label for="securityEmail">
						{{ $t('accountSecurity.email') }}
					</label>
					<input
						id="securityEmail"
						v-model.trim="email"
						type="email"
						autocomplete="email"
						maxlength="254"
						:disabled="loading"
						required
					/>
					<p class="hint">
						{{ $t('accountSecurity.privacyNotice') }}
						<RouterLink :to="{ name: 'LegalNoticesPage' }" @click="closeModal">
							{{ $t('common.legalNotices') }}
						</RouterLink>
					</p>
					<label for="securityPassword">
						{{ $t('accountSecurity.currentPassword') }}
					</label>
					<input
						id="securityPassword"
						v-model="password"
						type="password"
						autocomplete="current-password"
						:disabled="loading"
						required
					/>
					<button type="submit" :disabled="loading">
						{{ loading ? $t('common.loading') : $t('accountSecurity.sendLink') }}
					</button>
				</form>
				<form v-if="security.email || security.pendingEmail" class="removeEmailForm" @submit.prevent="removeEmail">
					<label for="removeEmailPassword">
						{{ $t('accountSecurity.currentPassword') }}
					</label>
					<input
						id="removeEmailPassword"
						v-model="removalPassword"
						type="password"
						autocomplete="current-password"
						:disabled="loading"
						required
					/>
					<button type="submit" :disabled="loading">
						{{ $t('accountSecurity.removeEmail') }}
					</button>
				</form>
			</template>
			<p v-else-if="loading">
				{{ $t('common.loading') }}
			</p>
			<p v-if="message" role="status">
				{{ message }}
			</p>
			<p v-if="error" role="alert">
				{{ error }}
			</p>
			<div class="modalActions">
				<button type="button" class="closeButton" :disabled="loading" @click="closeModal">
					{{ $t('modal.close') }}
				</button>
			</div>
		</section>
	</dialog>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import axios from 'axios';

import type { AccountSecurity } from '@dinorpg/core/models/user/accountSecurity.js';

import { UserService } from '../../services/user.service.js';
import { getSecurityLanguage } from '../../utils/accountSecurity';

const { t, locale } = useI18n();

const emit = defineEmits<{
	close: [];
}>();

const dialog = ref<HTMLDialogElement | null>(null);
const security = ref<AccountSecurity | null>(null);

const email = ref('');
const password = ref('');
const removalPassword = ref('');

const loading = ref(false);
const message = ref('');
const error = ref('');

function closeModal() {
	if (loading.value) return;
	email.value = '';
	password.value = '';
	removalPassword.value = '';
	dialog.value?.close();
	emit('close');
}

function setError(err: unknown) {
	const code = axios.isAxiosError(err) ? err.response?.data?.code : undefined;
	error.value =
		code === 'Security_invalid_password' ? t('accountSecurity.invalidPassword') : t('accountSecurity.requestFailed');
}

async function loadSecurity() {
	security.value = await UserService.getAccountSecurity();
}

async function requestVerification() {
	if (loading.value) return;
	loading.value = true;
	message.value = '';
	error.value = '';
	try {
		await UserService.requestEmailVerification(email.value, password.value, getSecurityLanguage(locale.value));
		message.value = t('accountSecurity.verificationSent');
		await loadSecurity();
	} catch (err) {
		setError(err);
	} finally {
		password.value = '';
		loading.value = false;
	}
}

async function removeEmail() {
	if (loading.value) return;
	loading.value = true;
	message.value = '';
	error.value = '';
	try {
		await UserService.removeEmail(removalPassword.value);
		message.value = t('accountSecurity.emailRemoved');
		await loadSecurity();
		email.value = '';
	} catch (err) {
		setError(err);
	} finally {
		removalPassword.value = '';
		password.value = '';
		loading.value = false;
	}
}

onMounted(async () => {
	dialog.value?.showModal();
	loading.value = true;
	try {
		await loadSecurity();
	} catch (err) {
		setError(err);
	} finally {
		loading.value = false;
	}
});
</script>

<style src="../../style/accountSecurity.scss" scoped lang="scss"></style>

<style scoped lang="scss">
.account-security-modal {
	box-sizing: border-box;
	width: min(520px, calc(100% - 32px));
	max-height: calc(100dvh - 32px);
	margin: auto;
	padding: 0;
	border: none;
	background: transparent;
	overflow-y: auto;
	&::backdrop {
		background: rgba(9, 9, 45, 0.6);
	}
	.securityPanel {
		width: 100%;
		margin: 0;
		overflow-wrap: anywhere;
	}
	.removeEmailForm {
		padding-top: 15px;
		border-top: 1px solid #bc683c;
	}
	.modalActions {
		display: flex;
		justify-content: center;
		margin-top: 5px;
	}
	.closeButton {
		min-width: 120px;
		background-color: #d69e68;
		color: #7b3f22;
		&:hover:not(:disabled) {
			background-color: #bc683c;
			color: #fff1ad;
		}
	}
}
</style>
