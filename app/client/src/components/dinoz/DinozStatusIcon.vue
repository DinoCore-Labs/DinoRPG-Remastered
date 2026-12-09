<template>
	<Tippy v-if="status?.displayed && status.icon && tooltip" theme="normal">
		<img class="status-icon" :src="status.icon" :alt="status.name" :style="iconStyle" />
		<template #content>
			<h1 v-html="formatText(status.name)" />
			<p v-if="status.description" v-html="formatText(status.description)" />
		</template>
	</Tippy>
	<img
		v-else-if="status?.displayed && status.icon"
		class="status-icon"
		:src="status.icon"
		:alt="status.name"
		:style="iconStyle"
	/>
	<span v-else-if="showHidden">{{ status?.name ?? `#${statusId}` }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useDinozStatus } from '../../composables/useDinozStatus';
import { formatText } from '../../utils/formatText';

const props = withDefaults(
	defineProps<{
		statusId: number | string;
		size?: number;
		showHidden?: boolean;
		tooltip?: boolean;
	}>(),
	{
		showHidden: false,
		tooltip: true
	}
);

const { getStatus } = useDinozStatus();
const status = computed(() => getStatus(props.statusId));
const iconStyle = computed(() =>
	props.size === undefined ? undefined : { width: `${props.size}px`, height: `${props.size}px` }
);
</script>

<style scoped lang="scss">
.status-icon {
	object-fit: contain;
	border: 1px solid transparent;
	border-radius: 5px;

	&:hover {
		border-color: white;
	}
}
</style>
