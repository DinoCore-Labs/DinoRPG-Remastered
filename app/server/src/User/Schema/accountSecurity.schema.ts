import { z } from 'zod';

export const recoveryEmailSchema = z
	.string()
	.trim()
	.max(254)
	.email()
	.transform(email => email.toLowerCase());

export const securityTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const securityLanguageSchema = z.enum(['FR', 'EN', 'ES', 'DE']).optional();

export const newPasswordSchema = z
	.string()
	.min(15)
	.max(72)
	.refine(password => Buffer.byteLength(password, 'utf8') <= 72, 'Password exceeds bcrypt byte limit');

export const requestEmailVerificationSchema = z.object({
	email: recoveryEmailSchema,
	password: z.string().min(1).max(1024),
	language: securityLanguageSchema
});

export const verifyEmailSchema = z.object({
	token: securityTokenSchema
});

export const removeEmailSchema = z.object({
	password: z.string().min(1).max(1024)
});

export const forgotPasswordSchema = z.object({
	email: recoveryEmailSchema,
	language: securityLanguageSchema
});

export const resetPasswordSchema = z
	.object({
		token: securityTokenSchema,
		newPassword: newPasswordSchema,
		confirmPassword: newPasswordSchema
	})
	.refine(data => data.newPassword === data.confirmPassword, {
		message: 'Passwords do not match',
		path: ['confirmPassword']
	});

export const accountSecurityResponseSchema = z.object({
	enabled: z.boolean(),
	email: z.string().nullable(),
	emailVerifiedAt: z.string().nullable(),
	pendingEmail: z.string().nullable(),
	pendingEmailExpiresAt: z.string().nullable()
});

export type RequestEmailVerificationInput = z.infer<typeof requestEmailVerificationSchema>;

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export type RemoveEmailInput = z.infer<typeof removeEmailSchema>;

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
