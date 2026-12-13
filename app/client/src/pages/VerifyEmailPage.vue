<template>
	<TitleHeader :title="$t('accountSecurity.verifyTitle')" :header="$t('accountSecurity.verifyTitle')" />
	<div class="securityPanel">
		<p v-if="verified" role="status">
			{{ $t('accountSecurity.verifySuccess') }}
		</p>
		<p v-else-if="!token" role="alert">
			{{ $t('accountSecurity.invalidToken') }}
		</p>
		<template v-else>
			<p>
				{{ $t('accountSecurity.verifyDescription') }}
			</p>
			<button type="button" :disabled="loading" @click="verify">
				{{ $t('accountSecurity.verifyEmail') }}
			</button>
		</template>
		<p v-if="error" role="alert">
			{{ error }}
		</p>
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

import { readSecurityToken } from '../utils/accountSecurity';

const route = useRoute();
const router = useRouter();

const { t } = useI18n();

const token = ref(readSecurityToken(route.hash));

const loading = ref(false);
const verified = ref(false);
const error = ref('');

onMounted(() => {
	if (route.hash) {
		void router.replace({
			path: route.path,
			hash: ''
		});
	}
});

async function verify() {
	if (!token.value || loading.value) return;
	loading.value = true;
	error.value = '';
	try {
		await UserService.verifyEmail(token.value);
		verified.value = true;
		token.value = '';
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
