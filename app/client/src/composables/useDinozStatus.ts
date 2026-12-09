import {
	DINOZ_STATUSES,
	getDinozStatus,
	type DinozStatusInfo
} from '@dinorpg/core/models/dinoz/statusDefinition.js';

import { getI18n } from '../i18n';
import { getImgURL } from '../utils/getImgURL';

export interface LocalizedDinozStatus extends Omit<DinozStatusInfo, 'icon'> {
	readonly icon: string | null;
	readonly iconName: string | null;
	readonly name: string;
	readonly description: string;
}

export function useDinozStatus() {
	function translate(key: string, fallback: string): string {
		const global = getI18n().global as unknown as { t: (key: string) => string };
		const value = global.t(key);
		return value === key || !value ? fallback : value;
	}

	function localizeStatus(status: DinozStatusInfo): LocalizedDinozStatus {
		return {
			...status,
			iconName: status.icon,
			icon: status.icon ? getImgURL('status', status.icon) || null : null,
			name: status.displayed ? translate(`status.name.${status.id}`, status.key) : status.key,
			description: status.displayed ? translate(`status.description.${status.id}`, '') : ''
		};
	}

	function getStatus(identifier: number | string | null | undefined): LocalizedDinozStatus | undefined {
		if (identifier == null) return undefined;
		const status = getDinozStatus(identifier);
		return status ? localizeStatus(status) : undefined;
	}

	function getStatuses(): LocalizedDinozStatus[] {
		return DINOZ_STATUSES.map(localizeStatus);
	}

	function getDisplayedStatuses(): LocalizedDinozStatus[] {
		return DINOZ_STATUSES.filter(status => status.displayed).map(localizeStatus);
	}

	function getAdminStatuses(): LocalizedDinozStatus[] {
		return DINOZ_STATUSES.filter(status => status.adminEditable).map(localizeStatus);
	}

	return { getStatus, getStatuses, getDisplayedStatuses, getAdminStatuses };
}
