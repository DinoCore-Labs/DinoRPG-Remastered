import { UserService } from '../services';
import { userStore } from '../store/userStore';

export const refreshWallet = async () => {
	const me = await UserService.me();
	const store = userStore();

	store.setGold(+me.gold);
	store.setTicket(+(me.treasureTicket ?? 0));
	store.setDemonTicket(+(me.demonTicket ?? 0));
};

export const refreshGold = async () => {
	const me = await UserService.me();
	userStore().setGold(+me.gold);
};

export const refreshTreasureTicket = async () => {
	const me = await UserService.me();
	userStore().setTicket(+me.treasureTicket);
};

export const refreshDemonTicket = async () => {
	const me = await UserService.me();
	userStore().setDemonTicket(+(me.demonTicket ?? 0));
};
