import { FastifyInstance } from 'fastify';

import { acceptGameRules } from '../Controller/acceptGameRules.controller.js';
import { checkNameUser } from '../Controller/checkNameUser.controller.js';
import { createUser } from '../Controller/createUser.controller.js';
import { deleteUser } from '../Controller/deleteUser.controller.js';
import {
	getAccountSecurityController,
	removeEmailController,
	requestEmailVerificationController,
	verifyEmailController
} from '../Controller/emailVerification.controller.js';
import { loginUser } from '../Controller/loginUser.controller.js';
import { logoutUser } from '../Controller/logoutUser.controller.js';
import { meUser } from '../Controller/meUser.controller.js';
import { forgotPasswordController, resetPasswordController } from '../Controller/passwordRecovery.controller.js';
import { resetUser } from '../Controller/resetUser.controller.js';
import { searchUsersByName } from '../Controller/searchUsersByName.controller.js';
import { userToolTip } from '../Controller/toolTipInfosUser.controller.js';
import {
	getOwnProfileController,
	getUserProfileController,
	updateProfileController,
	uploadAvatarController
} from '../Controller/userProfile.controller.js';
import {
	accountSecurityResponseSchema,
	forgotPasswordSchema,
	removeEmailSchema,
	requestEmailVerificationSchema,
	resetPasswordSchema,
	verifyEmailSchema
} from '../Schema/accountSecurity.schema.js';
import {
	acceptGameRulesSchema,
	changeUserPasswordSchema,
	confirmActionSchema,
	createUserResponseSchema,
	createUserSchema,
	loginResponseSchema,
	loginSchema,
	updateUserProfileResponseSchema,
	updateUserProfileSchema,
	userIdParamSchema,
	userNameParamSchema
} from '../Schema/user.schema.js';
import { changeUserPassword } from '../Service/changeUserPassword.service.js';

export async function userRoutes(app: FastifyInstance) {
	// Le hook de cookie prépare le navigateur avant la première inscription.
	app.get('/signup-device', async (_req, reply) => {
		return reply.header('Cache-Control', 'no-store').code(204).send();
	});

	// Routes GET
	// Me infos
	app.get(
		'/me',
		{
			preHandler: [app.authenticate],
			schema: {
				tags: ['Users']
			}
		},
		meUser
	);
	app.post(
		'/me/rules/accept',
		{
			preHandler: [app.authenticate],
			schema: {
				tags: ['Users'],
				body: acceptGameRulesSchema
			}
		},
		acceptGameRules
	);
	// Me profile
	app.get(
		'/me/profile',
		{
			preHandler: [app.authenticate],
			schema: {
				tags: ['Users']
			}
		},
		getOwnProfileController
	);
	app.patch(
		'/me/password',
		{
			preHandler: [app.authenticate],
			schema: {
				tags: ['Users'],
				body: changeUserPasswordSchema
			}
		},
		changeUserPassword
	);
	app.delete(
		'/me/delete',
		{
			preHandler: [app.authenticate],
			schema: {
				tags: ['Users'],
				body: confirmActionSchema
			}
		},
		deleteUser
	);
	app.post(
		'/me/reset',
		{
			preHandler: [app.authenticate],
			schema: {
				tags: ['Users'],
				body: confirmActionSchema
			}
		},
		resetUser
	);
	app.get(
		'/me/security',
		{
			preHandler: [app.authenticate],
			schema: {
				tags: ['Users'],
				response: {
					200: accountSecurityResponseSchema
				}
			}
		},
		getAccountSecurityController
	);
	app.post(
		'/me/email',
		{
			preHandler: [app.authenticate],
			config: {
				rateLimit: {
					max: 5,
					timeWindow: '15 minutes'
				}
			},
			schema: {
				tags: ['Users'],
				body: requestEmailVerificationSchema
			}
		},
		requestEmailVerificationController
	);
	app.post(
		'/email/verify',
		{
			config: {
				rateLimit: {
					max: 10,
					timeWindow: '15 minutes'
				}
			},
			schema: {
				tags: ['Users'],
				body: verifyEmailSchema
			}
		},
		verifyEmailController
	);
	app.delete(
		'/me/email',
		{
			preHandler: [app.authenticate],
			config: {
				rateLimit: {
					max: 5,
					timeWindow: '15 minutes'
				}
			},
			schema: {
				tags: ['Users'],
				body: removeEmailSchema
			}
		},
		removeEmailController
	);
	// Password recovery
	app.post(
		'/password/forgot',
		{
			config: {
				rateLimit: {
					max: 5,
					timeWindow: '15 minutes'
				}
			},
			schema: {
				tags: ['Users'],
				body: forgotPasswordSchema
			}
		},
		forgotPasswordController
	);
	app.post(
		'/password/reset',
		{
			config: {
				rateLimit: {
					max: 10,
					timeWindow: '15 minutes'
				}
			},
			schema: {
				tags: ['Users'],
				body: resetPasswordSchema
			}
		},
		resetPasswordController
	);
	// Check name of account creation
	app.get(
		'/check-name/:name',
		{
			schema: {
				tags: ['Users'],
				params: userNameParamSchema
			}
		},
		checkNameUser
	);
	// Search name of ranking
	app.get(
		'/search/:name',
		{
			schema: {
				tags: ['Users'],
				params: userNameParamSchema
			}
		},
		async (req, reply) => {
			const name = (req.params as any).name;
			const users = await searchUsersByName(name);
			reply.send(users);
		}
	);
	// UserCard
	app.get(
		'/tooltip/:id',
		{
			schema: {
				tags: ['Users'],
				params: userIdParamSchema
			}
		},
		async (req, reply) => {
			const res = await userToolTip(req);
			reply.send(res);
		}
	);
	// Profil public d'un autre joueur
	app.get('/:id/profile', { schema: { tags: ['Users'] } }, getUserProfileController);
	// Routes POST/PUT/PATCH
	app.post(
		'/register',
		{
			config: {
				rateLimit: {
					max: 5,
					timeWindow: '1 hour'
				}
			},
			schema: {
				tags: ['Users'],
				body: createUserSchema,
				response: {
					201: createUserResponseSchema
				}
			}
		},
		createUser
	);
	app.post(
		'/login',
		{
			config: {
				rateLimit: {
					max: 5,
					timeWindow: '5 minutes'
				}
			},
			schema: {
				tags: ['Users'],
				body: loginSchema,
				response: {
					200: loginResponseSchema
				}
			}
		},
		loginUser
	);
	app.put(
		'/me/profile',
		{
			preHandler: [app.authenticate],
			schema: {
				tags: ['Users'],
				body: updateUserProfileSchema,
				response: {
					200: updateUserProfileResponseSchema
				}
			}
		},
		updateProfileController
	);
	app.post('/me/avatar', { preHandler: [app.authenticate], schema: { tags: ['Users'] } }, uploadAvatarController);
	// Routes DELETE
	app.delete('/logout', { schema: { tags: ['Users'] } }, logoutUser);
}
