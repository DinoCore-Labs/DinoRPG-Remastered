import { BANK_EXCHANGE_RATE_JOB_KEY } from '@dinorpg/core/models/bank/constants.js';
import { GAME_RULES_ACCEPTANCE_REQUIRED_CODE, GAME_RULES_VERSION } from '@dinorpg/core/models/game/gameRules.js';
import { GAME_LOG_MAINTENANCE_JOB_KEY } from '@dinorpg/core/models/gamelog/constants.js';
import { MARKET_EXPIRATION_JOB_KEY } from '@dinorpg/core/models/market/constants.js';
import { UserRole } from '@dinorpg/core/models/user/userRole.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import fCookie from '@fastify/cookie';
import cors from '@fastify/cors';
import fjwt, { FastifyJWT } from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';
import { randomUUID } from 'crypto';
import Fastify, { FastifyError, FastifyReply, FastifyRequest, LogController } from 'fastify';
import {
	hasZodFastifySchemaValidationErrors,
	jsonSchemaTransform,
	jsonSchemaTransformObject,
	serializerCompiler,
	validatorCompiler,
	type ZodTypeProvider
} from 'fastify-type-provider-zod';

import { adminRoutes } from './Admin/Routes/admin.routes.js';
import { bankRoutes } from './Bank/Routes/bank.routes.js';
import { clanRoutes } from './Clan/Routes/clan.routes.js';
import { loadConfig } from './config/config.js';
import { healthcheckResponseSchema } from './config/healthcheck.schema.js';
import { configRoutes } from './config/Routes/config.routes.js';
import { trustLocalProxy } from './config/trustProxy.js';
import { devourerRoutes } from './Devourer/Routes/devourer.routes.js';
import { loadDialogs } from './Dialog/Controller/dialog.registry.js';
import { dialogRoutes } from './Dialog/Routes/dialog.routes.js';
import { dinozRoutes } from './Dinoz/Routes/dinoz.routes.js';
import { dojoRoutes } from './Dojo/Routes/dojo.routes.js';
import { mtDungeonRoutes } from './Dungeon/Routes/mtDungeon.routes.js';
import { fightRoutes } from './Fight/Routes/fight.routes.js';
import { forcebrutRoutes } from './Forcebrut/Routes/forcebrutTournament.routes.js';
import { forumRoutes } from './Forum/Routes/forum.routes.js';
import { gatherRoutes } from './Gather/Routes/gather.routes.js';
import { inventoryRoutes } from './Inventory/Routes/inventory.routes.js';
import { ensureJobsExist } from './jobs/ensureJobs.js';
import { ensureSecretsExist } from './jobs/ensureSecrets.js';
import { ACCOUNT_SECURITY_CLEANUP_JOB_KEY, accountSecurityCleanupJob } from './jobs/handlers/accountSecurityCleanup.js';
import { devourerMidnightResetJob } from './jobs/handlers/devourerMidnightReset.js';
import { checkEventNews } from './jobs/handlers/eventNews.js';
import { expireDueMarketOffersJob } from './jobs/handlers/expireMarketOffers.js';
import { gameLogMaintenanceJob } from './jobs/handlers/gameLogMaintenance.js';
import { healFountainPearlDinozJob } from './jobs/handlers/healFountainPearlDinoz.js';
import { itinerantMerchantMoveJob } from './jobs/handlers/itinerantMerchantMove.js';
import { rechargeScalesJob } from './jobs/handlers/rechargeScales.js';
import { refreshBankExchangeRateJob } from './jobs/handlers/refreshBankExchangeRate.js';
import {
	CHRISTMAS_DAILY_RESET_JOB_KEY,
	resetChristmasDailyProgressJob
} from './jobs/handlers/resetChristmasDailyProgress.js';
import { resetDinozShopAtMidnight } from './jobs/handlers/resetDinozShop.js';
import { resetDojoChallenge } from './jobs/handlers/resetDojoChallenge.js';
import { startScheduler } from './jobs/scheduler.js';
import { levelRoutes } from './Level/Routes/level.routes.js';
import { appDiscordClient } from './logger/appDiscordClient.js';
import { marketRoutes } from './Market/Routes/market.routes.js';
import { messagingRoutes } from './Messaging/Routes/messaging.routes.js';
import { missionsRoutes } from './Mission/Routes/mission.routes.js';
import { MonsterHuntManager } from './MonsterHunt/Controller/monsterHuntManager.controller.js';
import { newsRoutes } from './News/Routes/news.routes.js';
import { notificationRoutes } from './Notification/Routes/notification.routes.js';
import { prisma } from './prisma.js';
import { rankingRoutes } from './Ranking/Routes/ranking.routes.js';
import { reportRoutes } from './Report/Routes/report.routes.js';
import { roadmapRoutes } from './Roadmap/Routes/roadmap.routes.js';
import { shopRoutes } from './Shop/Routes/shop.routes.js';
import { trainingCenterRoutes } from './TrainingCenter/Routes/trainingCenter.routes.js';
import { tutorialRoutes } from './Tutorial/Routes/tutorial.routes.js';
import { userRoutes } from './User/Routes/user.routes.js';
import { TournamentManager } from './utils/tournamentManager.js';
import version from './utils/version.js';
import { versionRoutes } from './Version/Routes/version.routes.js';

const cfg = loadConfig();

const GAME_RULES_EXEMPT_PATHS = new Set(['/api/users/me', '/api/users/me/rules/accept']);

export interface BuildServerOptions {
	startBackgroundJobs?: boolean;
}

async function buildServer(options: BuildServerOptions = {}) {
	const { startBackgroundJobs = true } = options;
	const server = Fastify({
		logger: {
			level: process.env.LOG_LEVEL ?? 'info',
			redact: {
				paths: [
					'req.headers.authorization',
					'req.headers.cookie',
					'res.headers["set-cookie"]',
					'req.body.password',
					'req.body.oldPassword',
					'req.body.newPassword',
					'req.body.confirmPassword',
					'req.body.token',
					'req.body.email',
					'body.password',
					'body.oldPassword',
					'body.newPassword',
					'body.confirmPassword',
					'body.token',
					'body.email'
				],
				censor: '[REDACTED]'
			}
		},
		logController: new LogController({
			disableRequestLogging: true
		}),
		trustProxy: trustLocalProxy
	}).withTypeProvider<ZodTypeProvider>();
	server.addHook('onResponse', async (request, reply) => {
		const statusCode = reply.statusCode;
		const responseTime = Math.round(reply.elapsedTime);
		const pathname = request.url.split('?')[0];
		// Les appels réussis et rapides ne sont pas journalisés.
		if (statusCode < 400 && responseTime < 2000) {
			return;
		}
		const details = {
			category: 'http',
			method: request.method,
			path: pathname,
			statusCode,
			responseTime,
			requestId: request.id
		};
		if (statusCode >= 500) {
			request.log.error(details, 'HTTP server error');
		} else if (statusCode >= 400) {
			request.log.warn(details, 'HTTP client error');
		} else {
			request.log.warn(details, 'Slow HTTP request');
		}
	});
	//-------------------------------------------------------
	// Zod compilers
	//-------------------------------------------------------
	server.setValidatorCompiler(validatorCompiler);
	server.setSerializerCompiler(serializerCompiler);

	//-------------------------------------------------------
	// 1. CORS
	//-------------------------------------------------------
	const allowedOrigins = [cfg.selfUrl.origin, cfg.publicUrl.origin];
	if (cfg.adminUrl) {
		allowedOrigins.push(cfg.adminUrl.origin);
	}
	server.register(cors, {
		origin: allowedOrigins,
		credentials: true,
		methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
		allowedHeaders: ['Content-Type', 'Authorization']
	});
	//-------------------------------------------------------
	// Rate limiting
	//-------------------------------------------------------
	await server.register(rateLimit, {
		global: true,
		max: 1000,
		timeWindow: '1 minute',
		errorResponseBuilder: (request, context) => {
			const seconds = Math.max(1, Math.ceil(context.ttl / 1000));
			let code = 'Rate_limit_exceeded';
			if (request.url.startsWith('/api/users/login')) {
				code = 'Too_many_login_attempts';
			} else if (request.url.startsWith('/api/users/register')) {
				code = 'Too_many_registration_attempts';
			}
			return new ExpectedError(code, {
				statusCode: context.statusCode,
				params: {
					seconds: seconds
				}
			});
		}
	});
	//------------------------------------------------------
	// 2. Cookies (avant JWT)
	//------------------------------------------------------
	server.register(fCookie, {
		secret: cfg.secrets.cookie,
		hook: 'preHandler'
	});
	server.addHook('preHandler', async (req, reply) => {
		const DEVICE_COOKIE = cfg.secrets.deviceCookie;
		let deviceId = req.cookies?.[DEVICE_COOKIE];
		if (!deviceId || typeof deviceId !== 'string') {
			deviceId = randomUUID();
			reply.setCookie(DEVICE_COOKIE, deviceId, {
				path: '/',
				httpOnly: true,
				sameSite: 'lax',
				secure: cfg.isProduction,
				maxAge: 60 * 60 * 24 * 400
			});
		}
		(req as any).deviceId = deviceId;
	});
	//------------------------------------------------------
	// 3. JWT
	//------------------------------------------------------
	server.register(fjwt, {
		secret: cfg.secrets.jwt,
		cookie: {
			cookieName: 'access_token',
			signed: false
		}
	});
	//------------------------------------------------------
	// 4. Hook pour req.jwt
	//------------------------------------------------------
	server.addHook('preHandler', (req, reply, next) => {
		req.jwt = server.jwt;
		next();
	});
	//------------------------------------------------------
	// 5. Décorateur d’authentification
	//------------------------------------------------------
	server.decorate('authenticate', async (req: FastifyRequest, reply: FastifyReply) => {
		const token = req.cookies.access_token;
		if (!token) {
			return reply.status(401).send({ message: 'Authentication required' });
		}
		try {
			const decoded = req.jwt.verify<FastifyJWT['user']>(token);
			req.user = decoded;
			const requestPath = req.url.split('?')[0];
			const isGameRulesExempt = GAME_RULES_EXEMPT_PATHS.has(requestPath);
			const dbUser = await prisma.user.findUnique({
				where: {
					id: decoded.id
				},
				select: {
					role: true,
					bannedUntil: true,
					sessionVersion: true
				}
			});
			if (!dbUser || (decoded.sessionVersion ?? 0) !== dbUser.sessionVersion) {
				return reply.status(401).send({
					message: 'Invalid token'
				});
			}
			if (dbUser.bannedUntil && dbUser.bannedUntil > new Date()) {
				return reply.status(403).send({
					message: 'Account is banned'
				});
			}
			/*
			 * Le rôle peut avoir changé depuis la création du JWT.
			 *
			 * On utilise donc toujours le rôle actuel provenant
			 * de la base pour les contrôles d'autorisation.
			 */
			req.user = {
				...decoded,
				role: dbUser.role,
				sessionVersion: dbUser.sessionVersion
			};

			if (!isGameRulesExempt && decoded.gameRulesAcceptedVersion !== GAME_RULES_VERSION) {
				return reply.status(403).send({
					code: GAME_RULES_ACCEPTANCE_REQUIRED_CODE,
					currentVersion: GAME_RULES_VERSION
				});
			}
		} catch (error) {
			return reply.status(401).send({ message: 'Invalid token' });
		}
	});
	server.decorate('noAuth', async (req: FastifyRequest, _reply: FastifyReply) => {
		const token = req.cookies.access_token;
		if (!token) {
			return;
		}
		try {
			const decoded = req.jwt.verify<FastifyJWT['user']>(token);
			const dbUser = await prisma.user.findUnique({
				where: {
					id: decoded.id
				},
				select: {
					role: true,
					bannedUntil: true,
					sessionVersion: true
				}
			});
			if (
				!dbUser ||
				(decoded.sessionVersion ?? 0) !== dbUser.sessionVersion ||
				(dbUser.bannedUntil && dbUser.bannedUntil > new Date())
			) {
				return;
			}
			req.user = {
				...decoded,
				role: dbUser.role,
				sessionVersion: dbUser.sessionVersion
			};
		} catch {
			return;
		}
	});
	server.decorate('admin', async (req: FastifyRequest, reply: FastifyReply) => {
		const role = (req.user as any)?.role as UserRole;
		if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
			return reply.code(403).send({ message: 'Forbidden' });
		}
	});
	server.decorate('moderator', async (req: FastifyRequest, reply: FastifyReply) => {
		const role = (req.user as any)?.role as UserRole;
		if (role !== 'MODERATOR' && role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
			return reply.code(403).send({ message: 'Forbidden' });
		}
	});
	//------------------------------------------------------
	// EXTRA : Multipart pour les uploads
	//------------------------------------------------------
	server.register(multipart, {
		limits: {
			fileSize: 1_000_000 // 1MB max
		}
	});
	//------------------------------------------------------
	// 6. Swagger
	//------------------------------------------------------
	await server.register(swagger, {
		openapi: {
			openapi: '3.1.0',
			info: {
				title: 'DinoRPG API',
				description: 'API documentation',
				version: version
			},
			tags: [
				{ name: 'Users', description: 'User account and profile' },
				{ name: 'Inventory', description: 'Player inventory management' },
				{ name: 'Bank', description: 'Dinoland bank' },
				{ name: 'Dinoz', description: 'Dinoz actions and management' },
				{ name: 'Level', description: 'Level progression and skill learning' },
				{ name: 'Fight', description: 'Fight system' },
				{ name: 'Gather', description: 'Resource gathering actions' },
				{ name: 'Shop', description: 'Shops and purchases' },
				{ name: 'Ranking', description: 'Player rankings and leaderboard' },
				{ name: 'News', description: 'News endpoints' },
				{ name: 'Forum', description: 'Forum topics, messages and moderation' },
				{ name: 'Roadmap', description: 'Public roadmap endpoints' },
				{ name: 'CEF', description: 'Fosselave training center' },
				{ name: 'Admin', description: 'Administration endpoints' }
			]
		},
		transform: jsonSchemaTransform,
		transformObject: jsonSchemaTransformObject
	});
	await server.register(swaggerUI, {
		routePrefix: '/docs',
		uiConfig: {
			docExpansion: 'full',
			deepLinking: false
		},
		staticCSP: true,
		transformStaticCSP: header => header
	});
	//------------------------------------------------------
	// 7. Healthcheck
	//------------------------------------------------------
	server.get(
		'/healthcheck',
		{
			schema: {
				response: {
					200: healthcheckResponseSchema
				}
			}
		},
		async () => ({ status: 'OK' })
	);
	//------------------------------------------------------
	// 8. Dialog registry
	//------------------------------------------------------
	loadDialogs();
	//------------------------------------------------------
	// 9. Routes
	//------------------------------------------------------
	server.register(configRoutes, { prefix: 'api' });
	server.register(userRoutes, { prefix: 'api/users' });
	server.register(rankingRoutes, { prefix: 'api/ranking' });
	server.register(inventoryRoutes, { prefix: 'api/inventory' });
	server.register(shopRoutes, { prefix: 'api/shop' });
	server.register(bankRoutes, { prefix: 'api/bank' });
	server.register(dinozRoutes, { prefix: 'api/dinoz' });
	server.register(mtDungeonRoutes, { prefix: 'api/dungeon/mt' });
	server.register(fightRoutes, { prefix: 'api/fight' });
	server.register(levelRoutes, { prefix: 'api/level' });
	server.register(gatherRoutes, { prefix: 'api/gather' });
	server.register(newsRoutes, { prefix: 'api/news' });
	server.register(roadmapRoutes, { prefix: 'api/roadmap' });
	server.register(dialogRoutes, { prefix: 'api/dialog' });
	server.register(adminRoutes, { prefix: 'api/admin' });
	server.register(missionsRoutes, { prefix: 'api/missions' });
	server.register(messagingRoutes, { prefix: 'api/messaging' });
	server.register(reportRoutes, { prefix: 'api/reports' });
	server.register(trainingCenterRoutes, { prefix: 'api/cef' });
	server.register(marketRoutes, { prefix: 'api/market' });
	server.register(forcebrutRoutes, { prefix: 'api/forcebrut' });
	server.register(clanRoutes, { prefix: 'api/clan' });
	server.register(devourerRoutes, { prefix: 'api/devourer' });
	server.register(dojoRoutes, { prefix: 'api/dojo' });
	server.register(forumRoutes, { prefix: 'api/forum' });
	server.register(notificationRoutes, { prefix: 'api/notifications' });
	server.register(tutorialRoutes, { prefix: 'api/tutorial' });
	server.register(versionRoutes, { prefix: 'api' });
	//------------------------------------------------------
	// 10. Scheduler
	//------------------------------------------------------
	if (startBackgroundJobs) {
		await ensureJobsExist();
		await ensureSecretsExist(server.log);
		const stopScheduler = startScheduler(
			{
				'reset-dinoz-shop': resetDinozShopAtMidnight,
				'devourer-midnight-reset': devourerMidnightResetJob,
				'itinerant-merchant-move': () => itinerantMerchantMoveJob(server.log),
				'heal-fountain-pearl-dinoz': async () => {
					const result = await healFountainPearlDinozJob();
					server.log.info(
						{
							healedCount: result.healedCount
						},
						'[jobs] heal-fountain-pearl-dinoz processed'
					);
				},
				'recharge-magic-scales': async () => {
					const result = await rechargeScalesJob();
					server.log.info(result, '[jobs] recharge-magic-scales processed');
				},
				[ACCOUNT_SECURITY_CLEANUP_JOB_KEY]: accountSecurityCleanupJob,
				[MARKET_EXPIRATION_JOB_KEY]: () => expireDueMarketOffersJob(server.log),
				[GAME_LOG_MAINTENANCE_JOB_KEY]: () => gameLogMaintenanceJob(server.log),
				[BANK_EXCHANGE_RATE_JOB_KEY]: () => refreshBankExchangeRateJob(server.log),
				'reset-dojo-challenge': () => resetDojoChallenge(),
				[CHRISTMAS_DAILY_RESET_JOB_KEY]: resetChristmasDailyProgressJob,
				'check-event-news': () => checkEventNews(),
				...TournamentManager.HANDLERS,
				...MonsterHuntManager.HANDLERS
			},
			server.log
		);
		server.addHook('onClose', async () => {
			stopScheduler();
		});
	}
	//------------------------------------------------------
	// EXTRA: Tests
	//------------------------------------------------------
	server.post('/test-upload', async (req, reply) => {
		const file = await req.file();
		console.log('UPLOAD:', {
			filename: file?.filename,
			mimetype: file?.mimetype,
			truncated: file?.file.truncated
		});
		reply.send({ ok: true });
	});
	server.get('/debug-device', async req => {
		return {
			cookieIn: req.cookies?.dz_device ?? null,
			deviceId: (req as FastifyRequest & { deviceId?: string }).deviceId ?? null,
			ip: req.ip
		};
	});
	//------------------------------------------------------
	// EXTRA: Errors
	//------------------------------------------------------
	server.setErrorHandler((err, req, reply) => {
		// Expected errors
		if (err instanceof ExpectedError) {
			return reply.code(err.statusCode).send({
				code: err.code,
				message: err.message,
				params: err.params ?? {}
			});
		}
		const path = req.url.split('?')[0];
		const isSecurityRoute =
			path.startsWith('/api/users/password/') ||
			path === '/api/users/email/verify' ||
			path === '/api/users/me/email' ||
			path === '/api/users/me/security' ||
			path === '/api/users/me/password' ||
			path === '/api/users/register' ||
			path === '/api/users/login' ||
			/^\/api\/admin\/user\/[^/]+\/password$/.test(path);
		// Validation errors
		if (hasZodFastifySchemaValidationErrors(err)) {
			if (isSecurityRoute) {
				return reply.code(400).send({
					code: 'request.invalid',
					message: 'Invalid request payload'
				});
			}
			const firstValidation = err.validation[0];
			const isCustomCode =
				typeof firstValidation?.message === 'string' &&
				/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+$/.test(firstValidation.message);
			const code = isCustomCode ? firstValidation.message : 'request.invalid';
			return reply.code(400).send({
				code,
				message: firstValidation?.message ?? err.message,
				params: (firstValidation?.params as Record<string, unknown> | undefined) ?? {},
				errors: err.validation
			});
		}
		// Fastify HTTP errors
		const fe = err as FastifyError;
		if (typeof fe?.statusCode === 'number' && fe.statusCode >= 400 && fe.statusCode < 500) {
			return reply.code(fe.statusCode).send({
				code: 'request.invalid',
				message: isSecurityRoute ? 'Invalid request' : fe.message
			});
		}
		// Sensitive operations
		if (isSecurityRoute) {
			req.log.error(
				{
					requestId: req.id,
					path
				},
				'[security] Account operation failed'
			);
			return reply.code(500).send({
				code: 'Security_operation_failed'
			});
		}
		// Unexpected errors
		const errorId = randomUUID();
		reply.code(500);
		req.log.error({ err, errorId }, 'Unhandled server error');
		appDiscordClient.sendError(err, {
			scope: 'server.errorHandler',
			errorId,
			req,
			reply
		});
		return reply.send({
			code: 'server.internalError',
			message: 'Internal Server Error',
			errorId
		});
	});
	return server;
}

export default buildServer;
