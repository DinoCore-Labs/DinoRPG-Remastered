import type { GameRulesAcceptance } from '@dinorpg/core/models/game/gameRules.js';
import type { AccountSecurity, SecurityLanguage } from '@dinorpg/core/models/user/accountSecurity.js';
import type { CheckNameResponse } from '@dinorpg/core/models/user/checkNameResponse.js';
import type { UserData } from '@dinorpg/core/models/user/userData.js';
import type { UserProfile } from '@dinorpg/core/models/user/userProfile.js';
import type { UserToolTip } from '@dinorpg/core/models/user/userToolTip.js';
import type { EntitySearch } from '@dinorpg/core/models/utils/entitySearch.js';
import type { AxiosRequestConfig } from 'axios';

import { api } from '../utils/http';

export const UserService = {
	async register(name: string, password: string, gameRulesVersion: string): Promise<{ id: string; name: string }> {
		await api.get<void>('/users/signup-device');
		return api.post<{ id: string; name: string }>('/users/register', {
			name,
			password,
			gameRulesVersion
		});
	},
	login(name: string, password: string): Promise<{ success: true }> {
		return api.post<{ success: true }>('/users/login', {
			name,
			password
		});
	},
	logout(): Promise<void> {
		return api.delete<void>('/users/logout');
	},
	me(config?: AxiosRequestConfig): Promise<UserData> {
		return api.get<UserData>('/users/me', config);
	},
	checkName(name: string): Promise<CheckNameResponse> {
		return api.get<CheckNameResponse>(`/users/check-name/${encodeURIComponent(name)}`, {
			silent: true
		});
	},
	search(name: string): Promise<EntitySearch[]> {
		return api.get<EntitySearch[]>(`/users/search/${encodeURIComponent(name)}`);
	},
	getToolTip(id: string): Promise<UserToolTip> {
		return api.get<UserToolTip>(`/users/tooltip/${encodeURIComponent(id)}`, {
			silent: true
		});
	},
	getMyProfile(): Promise<UserProfile> {
		return api.get<UserProfile>('/users/me/profile');
	},
	getPublicProfile(id: string): Promise<UserProfile> {
		return api.get<UserProfile>(`/users/${encodeURIComponent(id)}/profile`);
	},
	updateProfile(data: Partial<UserProfile>): Promise<UserProfile> {
		const payload: Partial<UserProfile> = {};
		if (data.description !== undefined) payload.description = data.description;
		if (data.customText !== undefined) payload.customText = data.customText;
		if (data.gender !== undefined) payload.gender = data.gender;
		if (data.language !== undefined) payload.language = data.language;
		if (data.age !== undefined) payload.age = data.age;
		return api.put<UserProfile>('/users/me/profile', payload);
	},
	uploadAvatar(file: File): Promise<{ success: true }> {
		const form = new FormData();
		form.append('avatar', file);
		return api.post<{ success: true }>('/users/me/avatar', form, { timeout: 30000 });
	},
	changePassword(oldPassword: string, newPassword: string, confirmPassword: string): Promise<void> {
		return api.patch<void>('/users/me/password', {
			oldPassword,
			newPassword,
			confirmPassword
		});
	},
	acceptGameRules(version: string): Promise<GameRulesAcceptance> {
		return api.post<GameRulesAcceptance>('/users/me/rules/accept', {
			version
		});
	},
	deleteAccount(password: string): Promise<void> {
		return api.delete<void>('/users/me/delete', {
			data: { password }
		});
	},
	resetAccount(password: string): Promise<void> {
		return api.post<void>('/users/me/reset', {
			password
		});
	},
	getAccountSecurity(): Promise<AccountSecurity> {
		return api.get<AccountSecurity>('/users/me/security');
	},
	requestEmailVerification(email: string, password: string, language: SecurityLanguage): Promise<{ success: true }> {
		return api.post('/users/me/email', {
			email,
			password,
			language
		});
	},
	verifyEmail(token: string): Promise<void> {
		return api.post<void>('/users/email/verify', { token }, { skipAuthRedirect: true });
	},
	removeEmail(password: string): Promise<void> {
		return api.delete<void>('/users/me/email', {
			data: {
				password
			}
		});
	},
	forgotPassword(email: string, language: SecurityLanguage): Promise<{ success: true }> {
		return api.post(
			'/users/password/forgot',
			{
				email,
				language
			},
			{
				skipAuthRedirect: true
			}
		);
	},
	resetPassword(token: string, newPassword: string, confirmPassword: string): Promise<void> {
		return api.post<void>(
			'/users/password/reset',
			{
				token,
				newPassword,
				confirmPassword
			},
			{
				skipAuthRedirect: true
			}
		);
	}
};
