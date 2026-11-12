import 'reflect-metadata';
import path from 'node:path';
import {
  DefaultJobQueuePlugin,
  DefaultSchedulerPlugin,
  DefaultSearchPlugin,
  defaultOrderProcess,
  defaultRefundProcess,
  LanguageCode,
  VendureConfig,
} from '@vendure/core';
import { AssetServerPlugin } from '@vendure/asset-server-plugin';
import { DashboardPlugin } from '@vendure/dashboard/plugin';
import { GraphiqlPlugin } from '@vendure/graphiql-plugin';
import { commerceDirectory, readEnvironment } from './environment';
import { LocalWorkflowsPlugin, localShippingEligibilityChecker } from './plugins/local-workflows/plugin';
import { MailPlugin } from './plugins/mail/plugin';
import { razorpayPaymentHandler } from './plugins/razorpay/handler';
import { keepRefundPendingProcess } from './plugins/razorpay/refund-process';
import { RazorpayPlugin } from './plugins/razorpay/plugin';
import { AfterHoursPlugin } from './plugins/after-hours/plugin';
import { localPaymentHandler } from './plugins/local-workflows/simulator';
import { localCheckoutProcess } from './plugins/local-workflows/order-guards';
import { validateCustomerPassword } from './plugins/local-workflows/rules';
import { localApiRequestLimits } from './plugins/local-workflows/request-limits';

const env = readEnvironment();

/**
 * Plugins that own application tables. Their schema comes only from versioned migrations: schema:init builds the
 * core baseline WITHOUT them (the whole array is excluded in init-dev-database.ts), then runs the migrations, and
 * `npm run db:check-drift` proves entities and migrations agree.
 */
export const applicationPlugins = [LocalWorkflowsPlugin, MailPlugin, RazorpayPlugin, AfterHoursPlugin];

export const config: VendureConfig = {
  apiOptions: {
    hostname: '127.0.0.1',
    port: 3001,
    shopApiPath: 'shop-api',
    adminApiPath: 'admin-api',
    trustProxy: false,
    csrfPrevention: true,
    middleware: [
      { route: '/shop-api', beforeListen: true, handler: localApiRequestLimits },
      { route: '/admin-api', beforeListen: true, handler: localApiRequestLimits },
    ],
    cors: {
      origin: [env.shopOrigin, env.apiOrigin, env.dashboardOrigin],
      credentials: true,
    },
  },
  authOptions: {
    tokenMethod: ['bearer', 'cookie'],
    requireVerification: true,
    passwordValidationStrategy: { validate: (_ctx, password) => validateCustomerPassword(password) },
    sessionDuration: '8h',
    superadminCredentials: {
      identifier: env.superadminUsername,
      password: env.superadminPassword,
    },
    cookieOptions: {
      secret: env.cookieSecret,
      httpOnly: true,
      sameSite: 'lax',
      secure: false, // Local loopback HTTP only; production startup is blocked.
    },
  },
  dbConnectionOptions: {
    type: 'postgres',
    url: env.databaseUrl,
    synchronize: false,
    migrations: [path.join(__dirname, 'migrations/*.+(js|ts)')],
    logging: false,
    extra: { max: 10 },
  },
  assetOptions: { uploadMaxFileSize: 10_000_000 },
  paymentOptions: {
    // The explicit local simulator, plus Razorpay test mode / the local mock (verified server-side, no card handling here).
    // Which one the storefront offers is the PAYMENT_MODE setting; the simulator stays callable in every mode.
    paymentMethodHandlers: [localPaymentHandler, razorpayPaymentHandler],
    // Keep Vendure's own refund process and let a refund the gateway has not paid out yet stay Pending.
    refundProcess: [defaultRefundProcess, keepRefundPendingProcess],
  },
  shippingOptions: { shippingEligibilityCheckers: [localShippingEligibilityChecker] },
  orderOptions: {
    process: [localCheckoutProcess, defaultOrderProcess],
    orderByCodeAccessStrategy: {
      canAccessOrder: (ctx, order) => !!ctx.activeUserId && !!order.customer?.user?.verified && String(order.customer.user.id) === String(ctx.activeUserId),
    },
  },
  customFields: {
    Product: [
      { name: 'legacyId', type: 'string', public: true, unique: true, nullable: true, label: [{ languageCode: LanguageCode.en, value: 'Original catalog ID' }] },
      { name: 'realm', type: 'string', public: true, nullable: true, options: [{ value: 'angels' }, { value: 'demons' }] },
      { name: 'slogan', type: 'text', public: true, nullable: true },
      { name: 'frontCutout', type: 'text', public: true, nullable: true },
      { name: 'backCutout', type: 'text', public: true, nullable: true },
      { name: 'fixtureOnly', type: 'boolean', public: true, defaultValue: false, label: [{ languageCode: LanguageCode.en, value: 'Local fixture — not approved for sale' }] },
    ],
  },
  plugins: [
    ...applicationPlugins,
    GraphiqlPlugin.init(),
    AssetServerPlugin.init({
      route: 'assets',
      assetUploadDir: path.join(commerceDirectory, 'static/assets'),
      assetUrlPrefix: `${env.apiOrigin}/assets/`,
    }),
    DefaultSchedulerPlugin.init(),
    // Durable SQL job queue: a restart does not lose pending work. Redis is a future deployment choice.
    DefaultJobQueuePlugin.init({ useDatabaseForBuffer: true }),
    DefaultSearchPlugin.init({ bufferUpdates: false, indexStockStatus: true }),
    DashboardPlugin.init({ route: 'dashboard', appDir: path.join(commerceDirectory, 'build/dashboard') }),
  ],
};
