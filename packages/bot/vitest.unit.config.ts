import { defineConfig } from 'vitest/config';

export default defineConfig({
	tsconfig: './tsconfig.unit.json',
	test: {
		environment: 'node',
		include: ['test/unit/**/*.test.ts'],
		restoreMocks: true
	}
});
