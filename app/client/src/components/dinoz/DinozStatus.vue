<!--
  This file contains code derived from or adapted from:
  Eternaltwin DinoRPG
  Upstream file: https://gitlab.com/eternaltwin/dinorpg/dinorpg/-/blob/3a73bbc6d751e4916cc5fd2e5f23bc2cfd42fc6d/ed-ui/src/components/dinoz/DinozStatus.vue
  
  Copyright in the original contributions remains with the respective
  authors and contributors.
  
  Modified by DinoRPG Remastered contributors on 2026-02-09.
  See NOTICE.md and the Git history for provenance and modification details.
  
  SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="fx">
		<p>{{ $t('dinozPage.fx') }}</p>
		<div class="status">
			<DinozStatusIcon v-for="status in dinozStatus" :key="status.statusId" :status-id="status.statusId" />
		</div>
	</div>
</template>

<script setup lang="ts">
import type { DinozStatusLite } from '@dinorpg/core/models/dinoz/dinozStatus.js';

import DinozStatusIcon from './DinozStatusIcon.vue';

withDefaults(defineProps<{ dinozStatus?: DinozStatusLite[] }>(), {
	dinozStatus: () => []
});
</script>

<style lang="scss" scoped>
.fx {
	grid-area: status;
	justify-self: stretch;
	display: flex;
	flex-direction: column;
	background:
		url('../../assets/background/banniere_left.webp') no-repeat,
		url('../../assets/background/banniere_middle.webp') repeat-x,
		url('../../assets/background/banniere_right.webp') no-repeat;
	background-position-x: left, center, right;
	background-size: auto;
	box-shadow: inset 0 0 1px 2px #d3a76a;
	border-style: hidden solid solid solid;
	border-width: 0 1px 1px 1px;
	border-color: #9f5841;
	p {
		color: white;
		padding-left: 2px;
		font-size: 7.5pt;
		text-shadow: 0.5px 0 1px grey;
		text-transform: uppercase;
		font-family: 'Trebuchet MS', Arial, sans-serif;
		font-weight: bold;
		margin-top: 1.2px;
	}
	.status {
		background: linear-gradient(180deg, rgba(186, 107, 66, 1) 0%, rgba(211, 152, 96, 1) 100%);
		display: flex;
		flex-wrap: wrap;
		height: 100%;
		align-content: baseline;
	}
}
@media (max-width: 539px) {
	.fx {
		width: calc(100% - 1px);
	}
}
</style>
