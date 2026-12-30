import { DinozState } from '../../../../prisma/index.js';
import gameConfig from '../../config/game.config.js';
import { prisma } from '../../prisma.js';
import { toDinozPublicFiche } from '../../utils/dinoz/dinozFiche.mapper.js';
import { UpdateUserProfileInput } from '../Schema/user.schema.js';

export async function getOwnProfileService(userId: string) {
	const user = await prisma.user.findUnique({
		where: { id: userId },
		include: {
			clan: {
				select: {
					id: true,
					name: true
				}
			},
			dinoz: {
				where: {
					OR: [{ state: null }, { state: { not: DinozState.sacrificed } }]
				},
				select: {
					id: true,
					name: true,
					display: true,
					life: true,
					maxLife: true,
					level: true,
					raceId: true,
					status: {
						select: {
							statusId: true
						}
					},
					state: true,
					order: true
				}
			},
			profile: true,
			rewards: true,
			statsTracking: {
				select: {
					stat: true,
					quantity: true
				}
			},
			ranking: {
				select: {
					completion: true
				}
			}
		}
	});
	if (!user || !user.profile) return null;
	const avatar = user.profile.avatar
		? `data:${user.profile.avatarType};base64,${Buffer.from(user.profile.avatar).toString('base64')}`
		: null;
	return {
		id: user.id,
		name: user.name,
		createdAt: user.createdDate,
		clan: user.clan ? { id: user.clan.id, name: user.clan.name } : null,
		description: user.profile.description,
		customText: user.profile.customText,
		language: user.profile.language,
		gender: user.profile.gender,
		age: user.profile.age,
		avatar,
		completion: user.ranking?.completion ?? 0,
		dinoz: user.dinoz.map(d => {
			return toDinozPublicFiche({
				...d
			});
		}),
		rewards: user.rewards.map(r => r.rewardId),
		stats: user.statsTracking.map(s => ({ stat: s.stat, quantity: s.quantity })),
		keepSeedReincarnationCount: user.keepSeedReincarnationCount,
		classicReincarnationCount: user.classicReincarnationCount,
		maxKeepSeedReincarnations: gameConfig.dinoz.maxKeepSeedReincarnations
	};
}

export async function getUserProfileService(id: string) {
	const user = await prisma.user.findUnique({
		where: { id },
		include: {
			clan: {
				select: {
					id: true,
					name: true
				}
			},
			dinoz: {
				where: {
					OR: [{ state: null }, { state: { not: DinozState.sacrificed } }]
				},
				select: {
					id: true,
					name: true,
					display: true,
					life: true,
					maxLife: true,
					level: true,
					raceId: true,
					status: {
						select: {
							statusId: true
						}
					},
					state: true,
					order: true
				}
			},
			profile: true,
			rewards: true,
			statsTracking: {
				select: {
					stat: true,
					quantity: true
				}
			},
			ranking: {
				select: {
					completion: true
				}
			}
		}
	});
	if (!user || !user.profile) return null;
	const avatar = user.profile.avatar
		? `data:${user.profile.avatarType};base64,${Buffer.from(user.profile.avatar).toString('base64')}`
		: null;
	return {
		id: user.id,
		name: user.name,
		createdAt: user.createdDate,
		clan: user.clan ? { id: user.clan.id, name: user.clan.name } : null,
		description: user.profile.description,
		customText: user.profile.customText,
		language: user.profile.language,
		gender: user.profile.gender,
		age: user.profile.age,
		avatar,
		completion: user.ranking?.completion ?? 0,
		dinoz: user.dinoz.map(d => {
			return toDinozPublicFiche({
				...d
			});
		}),
		rewards: user.rewards.map(r => r.rewardId),
		stats: user.statsTracking.map(s => ({ stat: s.stat, quantity: s.quantity })),
		keepSeedReincarnationCount: user.keepSeedReincarnationCount,
		classicReincarnationCount: user.classicReincarnationCount,
		maxKeepSeedReincarnations: gameConfig.dinoz.maxKeepSeedReincarnations
	};
}

export async function updateProfileService(userId: string, data: UpdateUserProfileInput) {
	const updateData: {
		description?: string | null;
		customText?: string | null;
		language?: UpdateUserProfileInput['language'];
		gender?: UpdateUserProfileInput['gender'];
		age?: number | null;
	} = {};
	if ('description' in data) {
		updateData.description = data.description?.trim() || null;
	}
	if ('customText' in data) {
		updateData.customText = data.customText?.trim() || null;
	}
	if ('language' in data) {
		updateData.language = data.language;
	}
	if ('gender' in data) {
		updateData.gender = data.gender;
	}
	if ('age' in data) {
		updateData.age = data.age;
	}
	return prisma.userProfile.update({
		where: { userId },
		data: updateData
	});
}

export async function updateAvatarService(userId: string, buffer: Buffer) {
	const uint8 = new Uint8Array(buffer);
	return prisma.userProfile.update({
		where: { userId },
		data: {
			avatar: uint8,
			avatarType: 'image/webp'
		}
	});
}
