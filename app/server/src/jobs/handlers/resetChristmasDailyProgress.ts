import { resetChristmasDailyProgress } from '../../Events/Service/eventTracking.service.js';

export const CHRISTMAS_DAILY_RESET_JOB_KEY = 'reset-christmas-daily-progress';

export async function resetChristmasDailyProgressJob(): Promise<void> {
	await resetChristmasDailyProgress();
}
