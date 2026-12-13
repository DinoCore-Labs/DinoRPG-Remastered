<template>
	<section class="securityPanel">
		<h3>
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
				<input id="securityEmail" v-model.trim="email" type="email" autocomplete="email" maxlength="254" required />
				<p class="hint">
					{{ $t('accountSecurity.privacyNotice') }}
					<RouterLink :to="{ name: 'LegalNoticesPage' }">
						{{ $t('common.legalNotices') }}
					</RouterLink>
				</p>
				<label for="securityPassword">
					{{ $t('accountSecurity.currentPassword') }}
				</label>
				<input id="securityPassword" v-model="password" type="password" autocomplete="current-password" required />
				<button type="submit" :disabled="loading">
					{{ $t('accountSecurity.sendLink') }}
				</button>
			</form>
			<form v-if="security.email || security.pendingEmail" @submit.prevent="removeEmail">
				<label for="removeEmailPassword">
					{{ $t('accountSecurity.currentPassword') }}
				</label>
				<input
					id="removeEmailPassword"
					v-model="removalPassword"
					type="password"
					autocomplete="current-password"
					required
				/>
				<button type="submit" :disabled="loading">
					{{ $t('accountSecurity.removeEmail') }}
				</button>
			</form>
		</template>
		<p v-if="message" role="status">
			{{ message }}
		</p>
		<p v-if="error" role="alert">
			{{ error }}
		</p>
	</section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import axios from 'axios';

import type { AccountSecurity } from '@dinorpg/core/models/user/accountSecurity.js';

import { UserService } from '../../services/user.service.js';

import { getSecurityLanguage } from '../../utils/accountSecurity';

const { t, locale } = useI18n();

const security = ref<AccountSecurity | null>(null);

const email = ref('');
const password = ref('');
const removalPassword = ref('');

const loading = ref(false);
const message = ref('');
const error = ref('');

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
	try {
		await loadSecurity();
	} catch (err) {
		setError(err);
	}
});
</script>

<style src="../../style/accountSecurity.scss" scoped lang="scss"></style>
