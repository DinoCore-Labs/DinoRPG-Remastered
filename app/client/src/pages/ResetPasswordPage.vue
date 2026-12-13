<template>
	<TitleHeader :title="$t('accountSecurity.resetTitle')" :header="$t('accountSecurity.resetTitle')" />
	<div class="securityPanel">
		<p v-if="completed" role="status">
			{{ $t('accountSecurity.resetSuccess') }}
		</p>
		<p v-else-if="!token" role="alert">
			{{ $t('accountSecurity.invalidToken') }}
		</p>
		<form v-else @submit.prevent="submit">
			<label for="newPassword">
				{{ $t('accountSecurity.newPassword') }}
			</label>
			<input
				id="newPassword"
				v-model="password"
				type="password"
				autocomplete="new-password"
				minlength="15"
				maxlength="72"
				required
			/>
			<p class="hint">
				{{ $t('accountSecurity.passwordPolicy') }}
			</p>
			<label for="confirmPassword">
				{{ $t('accountSecurity.confirmPassword') }}
			</label>
			<input id="confirmPassword" v-model="confirmation" type="password" autocomplete="new-password" required />
			<p v-if="error" role="alert">
				{{ error }}
			</p>
			<button type="submit" :disabled="loading">
				{{ $t('accountSecurity.resetPassword') }}
			</button>
		</form>
		<RouterLink :to="{ name: 'ForgotPasswordPage' }">
			{{ $t('accountSecurity.requestNewLink') }}
		</RouterLink>
		<RouterLink :to="{ name: 'HomePage' }">
			{{ $t('accountSecurity.backToLogin') }}
		</RouterLink>
	</div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import axios from 'axios';

import TitleHeader from '../components/utils/TitleHeader.vue';

import { UserService } from '../services/user.service.js';

import { readSecurityToken, isNewPasswordValid } from '../utils/accountSecurity';

import { clearClientSession } from '../utils/clearSession';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();

const token = ref(readSecurityToken(route.hash));

const password = ref('');
const confirmation = ref('');

const completed = ref(false);
const loading = ref(false);
const error = ref('');

onMounted(() => {
	if (route.hash) {
		void router.replace({
			path: route.path,
			hash: ''
		});
	}
});

async function submit() {
	if (!token.value || loading.value) {
		return;
	}
	error.value = '';
	if (!isNewPasswordValid(password.value)) {
		error.value = t('accountSecurity.passwordPolicy');
		return;
	}
	if (password.value !== confirmation.value) {
		error.value = t('accountSecurity.passwordMismatch');
		return;
	}
	loading.value = true;
	try {
		await UserService.resetPassword(token.value, password.value, confirmation.value);
		clearClientSession();
		completed.value = true;
		token.value = '';
		password.value = '';
		confirmation.value = '';
	} catch (err) {
		if (axios.isAxiosError(err) && err.response?.data?.code === 'Security_invalid_token') {
			error.value = t('accountSecurity.invalidToken');
		} else {
			error.value = t('accountSecurity.requestFailed');
		}
	} finally {
		loading.value = false;
	}
}
</script>

<style src="../style/accountSecurity.scss" scoped lang="scss"></style>
