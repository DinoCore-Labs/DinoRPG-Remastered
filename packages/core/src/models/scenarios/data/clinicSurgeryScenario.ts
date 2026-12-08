import { defineScenario } from '../scenario.js';

export const CLINIC_SURGERY_SCENARIO_KEY = 'clinic_surgery';

export const CLINIC_SURGERY_SCENARIO_STEPS = {
	AVAILABLE: 0,
	COOLDOWN: 1
} as const;

export const clinicSurgeryScenario = defineScenario({
	key: CLINIC_SURGERY_SCENARIO_KEY,
	sid: 11,
	nameKey: 'scenarios.clinic_surgery.name',
	maxProgression: CLINIC_SURGERY_SCENARIO_STEPS.COOLDOWN
});
