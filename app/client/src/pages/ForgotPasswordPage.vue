<template>
	<TitleHeader :title="$t('accountSecurity.forgotTitle')" :header="$t('accountSecurity.forgotTitle')" />
	<div class="securityPanel">
		<p v-if="submitted" role="status">
			{{ $t('accountSecurity.forgotSuccess') }}
		</p>
		<form v-else @submit.prevent="submit">
			<p>
				{{ $t('accountSecurity.forgotDescription') }}
			</p>
			<label for="recoveryEmail">
				{{ $t('accountSecurity.email') }}
			</label>
			<input id="recoveryEmail" v-model.trim="email" type="email" autocomplete="email" maxlength="254" required />
			<p v-if="error" role="alert">
				{{ error }}
			</p>
			<button type="submit" :disabled="loading">
				{{ $t('accountSecurity.sendLink') }}
			</button>
		</form>
		<RouterLink :to="{ name: 'HomePage' }">
			{{ $t('accountSecurity.backToLogin') }}
		</RouterLink>
	</div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';

import TitleHeader from '../components/utils/TitleHeader.vue';

import { UserService } from '../services/user.service.js';

import { getSecurityLanguage } from '../utils/accountSecurity';

const { t, locale } = useI18n();

const email = ref('');
const submitted = ref(false);
const loading = ref(false);
const error = ref('');

async function submit() {
	if (loading.value) return;
	error.value = '';
	loading.value = true;
	try {
		await UserService.forgotPassword(email.value, getSecurityLanguage(locale.value));
		submitted.value = true;
		email.value = '';
	} catch {
		error.value = t('accountSecurity.requestFailed');
	} finally {
		loading.value = false;
	}
}
</script>

<style src="../style/accountSecurity.scss" scoped lang="scss"></style>
