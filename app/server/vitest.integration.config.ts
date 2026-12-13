import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		include: ['test/integration/**/*.test.ts'],
		setupFiles: ['test/integration.setup.ts'],
		env: {
			NODE_ENV: 'test',
			ACCOUNT_RECOVERY_ENABLED: 'false',
			SECURITY_RATE_LIMIT_SECRET: 'test_security_rate_limit_secret_1234567890',
			SMTP_HOST: 'smtp.example.invalid',
			SMTP_PORT: '465',
			SMTP_SECURE: 'true',
			SMTP_USER: 'test@example.invalid',
			SMTP_PASSWORD: 'test-only-password',
			SMTP_FROM: 'test@example.invalid',
			SMTP_FROM_NAME: 'DinoRPG Test'
		},
		clearMocks: true,
		restoreMocks: true,
		fileParallelism: false,
		testTimeout: 15_000,
		hookTimeout: 15_000
	}
});
