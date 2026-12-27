import "server-only";
import {
  createPinoLogger,
  DevSmsSender,
  GeminiMenuParser,
  GooglePlaceSearch,
  PrismaAddressRepository,
  PrismaCatalogRepository,
  PrismaSearchRepository,
  PrismaServiceArea,
  PrismaWaitlistRepository,
  TtlMemoryCache,
  UnconfiguredPlaceSearch,
  PrismaMenuRepository,
  PrismaMerchantApplicationRepository,
  PrismaStoreRepository,
  PrismaOwnerSalesQuery,
  PrismaZoneLocator,
  SupabaseDeliveryProofStorage,
  SupabaseKycStorage,
  UnconfiguredKycStorage,
  PdfReportRenderer,
  PdfStatementRenderer,
  PrismaReportData,
  PrismaReportDirectory,
  PrismaReportRuns,
  PrismaReportSchedules,
  SupabaseReportFiles,
  UnconfiguredReportFiles,
  XlsxReportRenderer,
  PrismaAuditLog,
  PrismaMerchantAdmin,
  PrismaOpsOrders,
  PrismaRiderAdmin,
  PrismaRiderOnboarding,
  PrismaSettings,
  PrismaStaff,
  PrismaZoneAdmin,
  PrismaOrderHistoryRepository,
  PrismaCallDirectory,
  PrismaCallLog,
  PrismaChatRepository,
  PrismaSupportRepository,
  GoogleSheetsSupportSheet,
  UnconfiguredSupportSheet,
  parseServiceAccount,
  parseSheetId,
  PrismaInboxRepository,
  PrismaTransactionRepository,
  PrismaFinanceRepository,
  PrismaPromoAdminRepository,
  PrismaRatingRepository,
  PrismaRewardsRepository,
  PrismaTicketRepository,
  SupabasePhotoStorage,
  UnconfiguredCallBridge,
  UnconfiguredMenuParser,
  UnconfiguredDeliveryProofStorage,
  UnconfiguredPhotoStorage,
  PostgresRateLimiter,
  PrismaInviteRepository,
  PrismaUserRoleRepository,
  SemaphoreSmsSender,
  SupabaseAuthGateway,
  PrismaDatabaseProbe,
  SupabasePhoneAccountAdmin,
  SupabaseStaffAccountGateway,
  SystemClock,
  CashOnDeliveryGateway,
  NodeContentHasher,
  PayMongoGateway,
  PayMongoWebhookVerifier,
  PrismaDispatchRepository,
  PrismaOrderRepository,
  PrismaPromoRepository,
  PrismaWebhookEventStore,
  UnconfiguredWebhookVerifier,
  payMongoModeOf,
  InAppNotificationSender,
  PrismaNotificationLog,
  PrismaPushSubscriptions,
  PrismaRecipientDirectory,
  SmsNotificationSender,
  WebPushSender,
  NoopAnalytics,
  NoopErrorReporter,
  PostHogAnalytics,
  PrismaAccountDataRepository,
  PrismaConsentRepository,
  PrismaFeatureSwitches,
  PrismaJobRunRepository,
  PrismaKycRetentionRepository,
  PrismaSystemStatusRepository,
  SentryErrorReporter,
  SupabaseAccountAuthAdmin,
  UnconfiguredAccountAuthAdmin,
  parseSentryDsn,
  PrismaKpiRepository,
  PrismaConsoleOverview,
  PrismaConsoleSearch,
  PrismaConsoleMerchants,
  PrismaConsoleOrders,
  PrismaConsoleAreas,
  PrismaConsolePayouts,
  PrismaConsolePromos,
  PrismaConsoleTags,
  PrismaConsoleRoles,
  PrismaConsoleUsers,
  PrismaConsoleLogs,
  PrismaSignInAudit,
  PrismaEntityActivity,
  PrismaConsoleRiders,
  PrismaConsoleSales,
  PrismaLedgerAdjustments,
  PrismaManualOrderLookup,
  PrismaPilotInviteRepository,
  PrismaPilotSettings,
  PrismaPabiliRepository,
  PrismaBusinessSettings,
  PrismaPointsLedger,
  PrismaPointsSettings,
  PrismaPabiliSettings,
  PrismaBetaListSwitch,
  PrismaBetaTesterRepository,
  SupabaseReceiptStorage,
  UnconfiguredReceiptStorage,
  RandomInviteCodes,
} from "@klikgo/adapters";
import {
  AddressService,
  AppError,
  AuthorizationService,
  BetaListGate,
  BetaTesterService,
  DistanceBandFee,
  FeedService,
  PlaceSearchService,
  PricingService,
  SearchService,
  ServiceabilityService,
  ServiceFee,
  SmallOrderFee,
  ZoneBaseFee,
  err,
  HealthService,
  InviteService,
  MenuImportService,
  MenuService,
  MerchantOnboardingService,
  MyStoresService,
  OwnerSalesService,
  MfaService,
  OtpSmsService,
  PhoneOtpService,
  PlaceholderPhoneSignIn,
  ReadinessService,
  StaffAuthService,
  StoreSettingsService,
  StorefrontService,
  LedgerService,
  OrderService,
  OrderStateMachine,
  PaymentEventService,
  PaymentGatewayRegistry,
  PaymentWebhookService,
  PromoService,
  OrderHistoryService,
  CallService,
  ChatService,
  SupportService,
  type ISupportSheet,
  InboxService,
  StatementService,
  TransactionService,
  ManualDisbursement,
  PayoutService,
  RemittanceService,
  ReportService,
  SettlementService,
  RatingService,
  RetentionAdminService,
  RewardsService,
  PointsService,
  RefundService,
  AdminOrderService,
  BackgroundJobs,
  ConsoleAccess,
  DispatchService,
  MerchantAdminService,
  RiderAdminService,
  RiderOnboardingService,
  SettingsService,
  StaffAdminService,
  ZoneAdminService,
  DistancePayRule,
  NearestAvailableStrategy,
  PabiliFloatStrategy,
  PabiliService,
  NotificationService,
  RiderService,
  TrackingService,
  OrderLifecycleService,
  PushSubscriptionService,
  type ICallBridge,
  type IMenuParser,
  type INotificationSender,
  type IPaymentGateway,
  type IRateLimiter,
  type IUserRoleRepository,
  type IAnalytics,
  type IErrorReporter,
  type Logger,
  AccountService,
  AnalyticsService,
  ConsentService,
  ErrorReportingService,
  KycRetentionService,
  SystemStatusService,
  KpiService,
  ConsoleOverviewService,
  ConsoleSearchService,
  ConsoleMerchantsService,
  ConsoleOrdersService,
  ConsoleAreasService,
  ConsolePayoutsService,
  ConsolePromosService,
  ConsoleTagsService,
  ConsoleRolesService,
  ConsoleUsersService,
  ConsoleLogsService,
  ConsoleReportsService,
  CsvReportRenderer,
  type IStaffAccountGateway,
  ConsoleRidersService,
  ConsoleSalesService,
  LedgerAdjustmentService,
  ManualOrderService,
  PilotInviteService,
  type Result,
} from "@klikgo/core";
import { FakeCallBridge, FakeMenuParser, FakePaymentGateway } from "@klikgo/core/testing";
import { getPrismaClient, LATEST_MIGRATION } from "@klikgo/db";
import { randomBytes, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv, type ServerEnv } from "./env";
import { onUnexpectedError } from "./http/api-response";
import { FakeCheckout } from "./payments/fake-checkout";
import { supabaseAdminClient } from "./supabase/admin-client";

/**
 * Composition root: the only place that picks concrete adapters for core ports
 * (replaces NestJS DI from docs/BUSINESS.md §10.3 "D"). Route handlers get services from here.
 */
export interface Container {
  readonly logger: Logger;
  readonly healthService: HealthService;
  /** Database reachable and migrated (GET /api/health/ready). */
  readonly readiness: ReadinessService;
  readonly authz: AuthorizationService;
  readonly userRoles: IUserRoleRepository;
  readonly rateLimiter: IRateLimiter;
  readonly otpSms: OtpSmsService;
  readonly storeSettings: StoreSettingsService;
  /** The merchant store picker: a person's stores with orders waiting at each. */
  readonly myStores: MyStoresService;
  readonly ownerSales: OwnerSalesService;
  readonly menu: MenuService;
  readonly menuImport: MenuImportService;
  readonly storefront: StorefrontService;
  readonly pricing: PricingService;
  readonly feed: FeedService;
  readonly search: SearchService;
  readonly serviceability: ServiceabilityService;
  readonly addresses: AddressService;
  readonly places: PlaceSearchService;
  /** True when address autocomplete has a key (the address screen hides it otherwise). */
  readonly placesConfigured: boolean;
  /** Staff invitations need the service-role key; an error explains what to configure otherwise. */
  inviteService(): Result<InviteService, AppError>;
  /** Partner applications and approvals (approval creates staff accounts: service-role key). */
  merchantOnboarding(): Result<MerchantOnboardingService, AppError>;
  /** Checkout quotes, placing orders (Idempotency-Key) and reading one order. */
  readonly orders: OrderService;
  /** POST /api/webhooks/paymongo: verify, then apply each event once. */
  readonly paymentWebhooks: PaymentWebhookService;
  readonly refunds: RefundService;
  /** Accept, reject, ready and cancel; the store's order board. */
  readonly lifecycle: OrderLifecycleService;
  /** Rider offers, expiry cascade and coordinator alerts (Phase 7). */
  readonly dispatch: DispatchService;
  /** The rider app: online switch, location, offers, job steps, delivery and earnings. */
  readonly riders: RiderService;
  /** The customer's live map. */
  readonly tracking: TrackingService;
  /** The ops console (Phase 8): live orders, zones, stores, rider KYC, settings and staff. */
  readonly adminOrders: AdminOrderService;
  readonly zoneAdmin: ZoneAdminService;
  readonly merchantAdmin: MerchantAdminService;
  readonly riderAdmin: RiderAdminService;
  readonly settingsAdmin: SettingsService;
  readonly staffAdmin: StaffAdminService;
  /** Applying to ride and uploading KYC documents. */
  readonly riderOnboarding: RiderOnboardingService;
  /** Phase 9: ratings, order history and reorder, referrals and loyalty, tickets and campaigns. */
  readonly ratings: RatingService;
  readonly orderHistory: OrderHistoryService;
  readonly rewards: RewardsService;
  /** Phase 14.10: points and tiers, recorded always and shown once an admin launches them. */
  readonly points: PointsService;
  /** Phase 14.3: the customer's notification inbox and money history. */
  readonly inbox: InboxService;
  readonly transactions: TransactionService;
  readonly statements: StatementService;
  /** Phase 14.4: order chats (customer and store, customer and rider) and private rider calls. */
  readonly chats: ChatService;
  readonly calls: CallService;
  /** Phase 14.5: the in-app Get help form, the console's Support inbox and the Sheet copy. */
  readonly support: SupportService;
  /** Phase 14.11: the console's Beta testers page (the numbers that may use the test code). */
  readonly betaTesters: BetaTesterService;
  readonly retentionAdmin: RetentionAdminService;
  /** Phase 10: weekly settlement, payouts and statements, cash hand-ins, reports. */
  readonly settlement: SettlementService;
  readonly payouts: PayoutService;
  readonly remittances: RemittanceService;
  readonly reports: ReportService;
  /** Dispatch ticks, queued messages and unfinished refunds (POST /api/internal/jobs). */
  readonly jobs: BackgroundJobs;
  readonly pushSubscriptions: PushSubscriptionService;
  /** CRON_SECRET for the jobs endpoint; null disables it. */
  readonly cronSecret: string | null;
  /** The local payment page (PAYMENT_GATEWAY=fake only); null everywhere else. */
  readonly fakeCheckout: FakeCheckout | null;
  /** True while the pre-launch placeholder sign-in code is on (sign-in screens say so). */
  readonly placeholderOtp: boolean;
  /** Phase 11: consent, the person's data rights, error reporting, the funnel, system status. */
  readonly consents: ConsentService;
  readonly account: AccountService;
  readonly errors: ErrorReportingService;
  readonly analytics: AnalyticsService;
  readonly systemStatus: SystemStatusService;
  /** Phase 12: the invite-only pilot and the KPI dashboard. */
  readonly pilotInvites: PilotInviteService;
  readonly kpis: KpiService;
  readonly consoleOverview: ConsoleOverviewService;
  readonly consoleSearch: ConsoleSearchService;
  /** Phase 14.2b: the console's operations lists and their create/edit actions. */
  readonly consoleOrders: ConsoleOrdersService;
  readonly manualOrders: ManualOrderService;
  readonly consoleSales: ConsoleSalesService;
  readonly ledgerAdjustments: LedgerAdjustmentService;
  readonly consoleRiders: ConsoleRidersService;
  readonly consoleMerchants: ConsoleMerchantsService;
  readonly consolePayouts: ConsolePayoutsService;
  readonly consoleTags: ConsoleTagsService;
  readonly consolePromos: ConsolePromosService;
  readonly consoleAreas: ConsoleAreasService;
  readonly consoleRoles: ConsoleRolesService;
  /** Invites, resends and two-step resets need the service-role key; listing does not. */
  readonly consoleUsers: ConsoleUsersService;
  readonly consoleLogs: ConsoleLogsService;
  readonly consoleReports: ConsoleReportsService;
  readonly pabili: PabiliService;
  /** Services bound to one request's Supabase session (cookies). */
  forRequest(supabase: SupabaseClient): RequestServices;
}

/** Request-scoped auth services. */
export interface RequestServices {
  readonly phoneOtp: PhoneOtpService;
  readonly staffAuth: StaffAuthService;
  readonly mfa: MfaService;
  readonly signOut: () => ReturnType<SupabaseAuthGateway["signOut"]>;
}

/** Wires services to adapters for the given configuration. */
export function createContainer(env: ServerEnv): Container {
  const logger = createPinoLogger({ level: env.LOG_LEVEL, service: "klikgo-web" });
  const clock = new SystemClock();
  const prisma = getPrismaClient();
  const authz = new AuthorizationService();
  const userRoles = new PrismaUserRoleRepository(prisma);
  const invites = new PrismaInviteRepository(prisma);
  const transactionRepository = new PrismaTransactionRepository(prisma);
  const rateLimiter = new PostgresRateLimiter(prisma);
  const sms = env.SEMAPHORE_API_KEY
    ? new SemaphoreSmsSender({
        apiKey: env.SEMAPHORE_API_KEY,
        senderName: env.SEMAPHORE_SENDER_NAME,
        logger,
      })
    : new DevSmsSender(logger);
  let invite: InviteService | undefined;
  let onboarding: MerchantOnboardingService | undefined;
  const admin = supabaseAdminClient();
  const placeholderCode = placeholderOtpCode(env, admin !== null, logger);
  const stores = new PrismaStoreRepository(prisma);
  const menus = new PrismaMenuRepository(prisma);
  const cache = new TtlMemoryCache();
  const serviceArea = new PrismaServiceArea(prisma);
  const catalog = new PrismaCatalogRepository(prisma);
  const photos = admin
    ? new SupabasePhotoStorage(admin, logger)
    : new UnconfiguredPhotoStorage(env.NEXT_PUBLIC_SUPABASE_URL);
  // Delivery fee: the zone's distance bands first, otherwise base fee + per-km (OCP: add strategies).
  // Runtime switches (admin settings): cash-only mode and the flat delivery fee (doc §12).
  const switches = new PrismaFeatureSwitches(prisma);
  // Pilot switches (Phase 12): invite-only, food-only scope, scheduled orders.
  const pilot = new PrismaPilotSettings(prisma);
  // Pabili switch and limits (Phase 13).
  const pabiliSettings = new PrismaPabiliSettings(prisma);
  // Beta list (Phase 14.11): which numbers may use the test code, and its on/off switch.
  const betaTesterRepository = new PrismaBetaTesterRepository(prisma);
  const betaListSwitch = new PrismaBetaListSwitch(prisma);
  const betaListGate = new BetaListGate({
    listSwitch: betaListSwitch,
    testers: betaTesterRepository,
  });
  // Business settings (Phase 14.6): order times, unpaid cancel, coaching, commission, strikes.
  const businessSettings = new PrismaBusinessSettings(prisma);
  const pricing = new PricingService({
    catalog,
    serviceArea,
    delivery: [new DistanceBandFee(), new ZoneBaseFee()],
    surcharges: [new SmallOrderFee(), new ServiceFee()],
    clock,
    switches,
    pilot,
  });
  const feed = new FeedService({ serviceArea, catalog, pricing, photos, cache, clock, pilot });
  const menu = new MenuService({
    menus,
    photos,
    authz,
    logger,
    newId: randomUUID,
  });

  // Payments: one gateway per family of methods (OCP: a new gateway is one more entry here).
  const payments = paymentSetup(env, logger);
  const gateways = new PaymentGatewayRegistry([
    ...(payments.online ? [payments.online] : []),
    new CashOnDeliveryGateway(),
  ]);
  const orderStore = new PrismaOrderRepository(prisma);
  const ledger = new LedgerService();
  const states = new OrderStateMachine();

  // Notifications: one sender per channel (OCP). Push only with VAPID keys; SMS through the same
  // sender as sign-in codes (Semaphore, or the dev logger locally).
  const recipients = new PrismaRecipientDirectory(prisma);
  const pushStore = new PrismaPushSubscriptions(prisma);
  const vapid = vapidKeys(env, logger);
  const senders: INotificationSender[] = [
    new InAppNotificationSender(),
    new SmsNotificationSender({ sms, numbers: recipients }),
    ...(vapid ? [new WebPushSender({ subscriptions: pushStore, vapid, logger })] : []),
  ];
  const notifications = new NotificationService({
    senders,
    log: new PrismaNotificationLog(prisma),
    recipients,
    logger,
    settings: businessSettings,
  });
  const dispatchStore = new PrismaDispatchRepository(prisma);
  // Nearest free rider under their cash limit; pay by road distance (OCP: swap either strategy).
  const dispatch = new DispatchService({
    repo: dispatchStore,
    settings: dispatchStore,
    // Pabili jobs only for riders whose float covers the budget (Phase 13).
    strategy: new PabiliFloatStrategy(new NearestAvailableStrategy()),
    payRule: new DistancePayRule(),
    orders: orderStore,
    messages: notifications,
    clock,
    logger,
  });
  const audit = new PrismaAuditLog(prisma);
  const chatStore = new PrismaChatRepository(prisma);
  const consoleAccess = new ConsoleAccess(authz, audit);
  const entityActivity = new PrismaEntityActivity(prisma);
  const pilotInvites = new PilotInviteService({
    invites: new PrismaPilotInviteRepository(prisma),
    settings: pilot,
    codes: new RandomInviteCodes(),
    access: consoleAccess,
    sms,
    clock,
    logger,
    appUrl: env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  });
  const hasher = new NodeContentHasher();
  const finance = new PrismaFinanceRepository(prisma);
  const settlement = new SettlementService({
    settlements: finance,
    access: consoleAccess,
    clock,
    logger,
  });
  const rewards = new RewardsService({
    rewards: new PrismaRewardsRepository(prisma),
    hasher,
    clock,
    logger,
  });
  const pointsSettings = new PrismaPointsSettings(prisma);
  const pointsLedger = new PrismaPointsLedger(prisma);
  const points = new PointsService({
    ledger: pointsLedger,
    reader: pointsLedger,
    settings: pointsSettings,
    access: consoleAccess,
    logger,
  });
  const kycStorage = admin ? new SupabaseKycStorage(admin, logger) : new UnconfiguredKycStorage();
  const consoleReports = new ConsoleReportsService({
    access: consoleAccess,
    schedules: new PrismaReportSchedules(prisma),
    runs: new PrismaReportRuns(prisma),
    data: new PrismaReportData(prisma),
    files: admin ? new SupabaseReportFiles(admin, logger) : new UnconfiguredReportFiles(),
    directory: new PrismaReportDirectory(prisma),
    renderers: [new CsvReportRenderer(), new XlsxReportRenderer(), new PdfReportRenderer()],
    settings: businessSettings,
    notifier: notifications,
    clock,
    logger,
  });
  const refunds = new RefundService({
    orders: orderStore,
    payments: orderStore,
    gateways,
    ledger,
    authz,
    logger,
  });
  const lifecycle = new OrderLifecycleService({
    orders: orderStore,
    lifecycle: orderStore,
    states,
    authz,
    refunds,
    notifier: notifications,
    dispatch,
    logger,
  });
  const paymentWebhooks = new PaymentWebhookService({
    verifier: payments.webhookSecret
      ? new PayMongoWebhookVerifier({
          webhookSecret: payments.webhookSecret,
          mode: payMongoModeOf(env.PAYMONGO_SECRET_KEY),
        })
      : new UnconfiguredWebhookVerifier(),
    events: new PaymentEventService({
      events: new PrismaWebhookEventStore(prisma),
      payments: orderStore,
      ledger,
      states,
      refunds,
      notifier: notifications,
      logger,
    }),
    clock,
    logger,
  });

  const merchantOnboarding = (): Result<MerchantOnboardingService, AppError> => {
    if (onboarding) return { ok: true, value: onboarding };
    if (!admin) return err(notConfigured("Merchant approvals"));
    onboarding = new MerchantOnboardingService({
      applications: new PrismaMerchantApplicationRepository(prisma),
      zones: new PrismaZoneLocator(prisma),
      accounts: new SupabaseStaffAccountGateway(admin, logger),
      rateLimiter,
      authz,
      settings: businessSettings,
      clock,
      logger,
    });
    return { ok: true, value: onboarding };
  };
  const orders = new OrderService({
    pricing,
    promos: new PromoService({ promos: new PrismaPromoRepository(prisma), clock }),
    orders: orderStore,
    gateways,
    hasher,
    authz,
    clock,
    logger,
    notifier: notifications,
    switches,
    access: pilotInvites,
    pilot,
  });
  const riderOnboardingStore = new PrismaRiderOnboarding(prisma);
  const consoleRolesQuery = new PrismaConsoleRoles(prisma);
  const staffAccounts: IStaffAccountGateway = admin
    ? new SupabaseStaffAccountGateway(admin, logger)
    : {
        createInvite: () => Promise.resolve(err(notConfigured("Staff invitations"))),
        recoveryLink: () => Promise.resolve(err(notConfigured("Staff invitations"))),
        removeTotp: () => Promise.resolve(err(notConfigured("Two-step resets"))),
      };
  const signIns = new PrismaSignInAudit(prisma);

  return {
    logger,
    healthService: new HealthService({ clock, version: env.APP_VERSION }),
    readiness: new ReadinessService({
      database: new PrismaDatabaseProbe(prisma),
      ...(kycStorage instanceof SupabaseKycStorage ? { storage: kycStorage } : {}),
      expectedSchemaVersion: LATEST_MIGRATION,
      logger,
    }),
    authz,
    userRoles,
    rateLimiter,
    otpSms: new OtpSmsService({ sms, logger }),
    storeSettings: new StoreSettingsService({ stores, authz }),
    myStores: new MyStoresService({ summaries: stores, authz }),
    ownerSales: new OwnerSalesService({ query: new PrismaOwnerSalesQuery(prisma), authz, clock }),
    menu,
    menuImport: new MenuImportService({
      parser: menuParser(env, logger),
      rateLimiter,
      authz,
      logger,
    }),
    storefront: new StorefrontService({
      storefronts: stores,
      menus,
      menuService: menu,
      clock,
      pilot,
    }),
    pricing,
    feed,
    search: new SearchService({ serviceArea, search: new PrismaSearchRepository(prisma), feed }),
    serviceability: new ServiceabilityService({
      serviceArea,
      waitlist: new PrismaWaitlistRepository(prisma),
      rateLimiter,
      logger,
    }),
    addresses: new AddressService({
      addresses: new PrismaAddressRepository(prisma),
      serviceArea,
      authz,
    }),
    places: new PlaceSearchService({
      places: env.GOOGLE_MAPS_API_KEY
        ? new GooglePlaceSearch({ apiKey: env.GOOGLE_MAPS_API_KEY, logger })
        : new UnconfiguredPlaceSearch(),
      cache,
      rateLimiter,
    }),
    placesConfigured: Boolean(env.GOOGLE_MAPS_API_KEY),
    merchantOnboarding,
    inviteService() {
      if (invite) return { ok: true, value: invite };
      if (!admin) return err(notConfigured("Staff invitations"));
      invite = new InviteService({
        accounts: new SupabaseStaffAccountGateway(admin, logger),
        roles: userRoles,
        invites,
        authz,
        clock,
        logger,
      });
      return { ok: true, value: invite };
    },
    orders,
    paymentWebhooks,
    lifecycle,
    dispatch,
    adminOrders: new AdminOrderService({
      access: consoleAccess,
      orders: new PrismaOpsOrders(prisma),
      dispatchJobs: dispatchStore,
      dispatchSettings: dispatchStore,
      payRule: new DistancePayRule(),
      lifecycle,
      refunds,
      messages: notifications,
      settings: businessSettings,
      clock,
      logger,
    }),
    zoneAdmin: new ZoneAdminService({ access: consoleAccess, zones: new PrismaZoneAdmin(prisma) }),
    merchantAdmin: new MerchantAdminService({
      access: consoleAccess,
      merchants: new PrismaMerchantAdmin(prisma),
      clock,
    }),
    riderAdmin: new RiderAdminService({
      access: consoleAccess,
      riders: new PrismaRiderAdmin(prisma),
      storage: kycStorage,
      messages: notifications,
      settings: businessSettings,
      clock,
    }),
    settingsAdmin: new SettingsService({
      access: consoleAccess,
      settings: new PrismaSettings(prisma),
      onFlagChanged: () => {
        switches.forget();
        pilot.forget();
        pabiliSettings.forget();
        businessSettings.forget();
        betaListSwitch.forget();
        pointsSettings.forget();
      },
    }),
    betaTesters: new BetaTesterService({
      access: consoleAccess,
      testers: betaTesterRepository,
      settings: new PrismaSettings(prisma),
      clock,
      onSwitchChanged: () => betaListSwitch.forget(),
    }),
    staffAdmin: new StaffAdminService({ access: consoleAccess, staff: new PrismaStaff(prisma) }),
    riderOnboarding: new RiderOnboardingService({
      onboarding: riderOnboardingStore,
      storage: kycStorage,
      logger,
    }),
    riders: new RiderService({
      riders: dispatchStore,
      dispatch,
      orders: orderStore,
      notifier: notifications,
      ledger,
      proofs: admin
        ? new SupabaseDeliveryProofStorage(admin, logger)
        : new UnconfiguredDeliveryProofStorage(),
      limiter: rateLimiter,
      clock,
      logger,
    }),
    tracking: new TrackingService({
      tracking: dispatchStore,
      settings: dispatchStore,
      authz,
      clock,
    }),
    ratings: new RatingService({ ratings: new PrismaRatingRepository(prisma), clock, logger }),
    orderHistory: new OrderHistoryService({
      history: new PrismaOrderHistoryRepository(prisma),
      pricing,
    }),
    rewards,
    points,
    inbox: new InboxService({ inbox: new PrismaInboxRepository(prisma), clock }),
    transactions: new TransactionService({ transactions: transactionRepository, clock }),
    statements: new StatementService({
      transactions: transactionRepository,
      renderer: new PdfStatementRenderer(),
      clock,
    }),
    chats: new ChatService({
      chats: chatStore,
      authz,
      limiter: rateLimiter,
      notifier: notifications,
      recipients,
      clock,
      logger,
    }),
    calls: new CallService({
      chats: chatStore,
      directory: new PrismaCallDirectory(prisma),
      bridge: callBridge(env),
      log: new PrismaCallLog(prisma),
      limiter: rateLimiter,
      logger,
    }),
    support: new SupportService({
      messages: new PrismaSupportRepository(prisma),
      sheet: supportSheet(env, logger),
      access: consoleAccess,
      rateLimiter,
      clock,
      logger,
    }),
    retentionAdmin: new RetentionAdminService({
      access: consoleAccess,
      tickets: new PrismaTicketRepository(prisma),
      promos: new PrismaPromoAdminRepository(prisma),
    }),
    settlement,
    payouts: new PayoutService({
      payouts: finance,
      access: consoleAccess,
      authz,
      disbursement: new ManualDisbursement(),
      logger,
    }),
    remittances: new RemittanceService({ remittances: finance, access: consoleAccess, logger }),
    reports: new ReportService({ reports: finance, access: consoleAccess }),
    jobs: new BackgroundJobs({
      notifications,
      lifecycle: orderStore,
      refunds,
      dispatch,
      rewards,
      points,
      settlement,
      reports: consoleReports,
      kycRetention: new KycRetentionService({
        retention: new PrismaKycRetentionRepository(prisma),
        files: kycStorage,
        audit,
        clock,
        logger,
      }),
      runs: { repository: new PrismaJobRunRepository(prisma), clock },
      logger,
    }),
    pushSubscriptions: new PushSubscriptionService({
      store: pushStore,
      publicKey: vapid?.publicKey ?? null,
    }),
    cronSecret: env.CRON_SECRET ?? null,
    refunds,
    fakeCheckout:
      payments.fake && payments.webhookSecret
        ? new FakeCheckout({
            payments: orderStore,
            webhooks: paymentWebhooks,
            webhookSecret: payments.webhookSecret,
            clock,
          })
        : null,
    placeholderOtp: placeholderCode !== undefined,
    consents: new ConsentService({ consents: new PrismaConsentRepository(prisma) }),
    account: new AccountService({
      accounts: new PrismaAccountDataRepository(prisma),
      authAdmin: admin
        ? new SupabaseAccountAuthAdmin(admin, logger)
        : new UnconfiguredAccountAuthAdmin(),
      audit,
      rateLimiter,
      clock,
      logger,
    }),
    errors: new ErrorReportingService({
      reporter: errorReporter(env, logger),
      rateLimiter,
      logger,
    }),
    analytics: new AnalyticsService({ analytics: analytics(env, logger), clock, logger }),
    pilotInvites,
    kpis: new KpiService({ access: consoleAccess, kpis: new PrismaKpiRepository(prisma), clock }),
    consoleOverview: new ConsoleOverviewService({
      access: consoleAccess,
      query: new PrismaConsoleOverview(prisma),
      settings: businessSettings,
      clock,
    }),
    consoleSearch: new ConsoleSearchService({
      access: consoleAccess,
      query: new PrismaConsoleSearch(prisma),
    }),
    consoleOrders: new ConsoleOrdersService({
      access: consoleAccess,
      query: new PrismaConsoleOrders(prisma),
      settings: businessSettings,
      clock,
    }),
    manualOrders: new ManualOrderService({
      access: consoleAccess,
      lookup: new PrismaManualOrderLookup(prisma),
      orders,
      // One key per console submission; a double click is caught by the form, not the key.
      newKey: () => `console-${randomUUID()}`,
    }),
    consoleSales: new ConsoleSalesService({
      access: consoleAccess,
      query: new PrismaConsoleSales(prisma),
      clock,
    }),
    ledgerAdjustments: new LedgerAdjustmentService({
      access: consoleAccess,
      adjustments: new PrismaLedgerAdjustments(prisma),
      logger,
    }),
    consoleRiders: new ConsoleRidersService({
      access: consoleAccess,
      query: new PrismaConsoleRiders(prisma),
      onboarding: riderOnboardingStore,
      clock,
    }),
    consoleMerchants: new ConsoleMerchantsService({
      access: consoleAccess,
      query: new PrismaConsoleMerchants(prisma),
      // Approvals need the service-role key, an admin-entered application does not; without the
      // key the form explains what to configure, like the public partner form.
      onboarding: {
        apply: (input, context) => {
          const service = merchantOnboarding();
          return service.ok ? service.value.apply(input, context) : Promise.resolve(service);
        },
      },
      settings: businessSettings,
      clock,
    }),
    consolePayouts: new ConsolePayoutsService({
      access: consoleAccess,
      query: new PrismaConsolePayouts(prisma),
      clock,
    }),
    consoleTags: new ConsoleTagsService({
      access: consoleAccess,
      query: new PrismaConsoleTags(prisma),
      clock,
    }),
    consolePromos: new ConsolePromosService({
      access: consoleAccess,
      query: new PrismaConsolePromos(prisma),
      activity: entityActivity,
      clock,
    }),
    consoleAreas: new ConsoleAreasService({
      access: consoleAccess,
      query: new PrismaConsoleAreas(prisma),
      activity: entityActivity,
      clock,
    }),
    consoleRoles: new ConsoleRolesService({
      access: consoleAccess,
      query: consoleRolesQuery,
      activity: entityActivity,
      clock,
    }),
    consoleUsers: new ConsoleUsersService({
      access: consoleAccess,
      query: new PrismaConsoleUsers(prisma),
      roles: consoleRolesQuery,
      inviter: new InviteService({
        accounts: staffAccounts,
        roles: userRoles,
        invites,
        authz,
        clock,
        logger,
      }),
      invites,
      accounts: staffAccounts,
      activity: entityActivity,
      clock,
    }),
    consoleReports,
    consoleLogs: new ConsoleLogsService({
      access: consoleAccess,
      query: new PrismaConsoleLogs(prisma),
      clock,
    }),
    pabili: (() => {
      const store = new PrismaPabiliRepository(prisma);
      return new PabiliService({
        settings: pabiliSettings,
        pabili: store,
        receipts: admin
          ? new SupabaseReceiptStorage(admin, logger)
          : new UnconfiguredReceiptStorage(),
        serviceArea,
        pricing,
        riders: dispatchStore,
        dispatch,
        states,
        authz,
        hasher,
        clock,
        logger,
        access: pilotInvites,
      });
    })(),
    systemStatus: new SystemStatusService({
      access: consoleAccess,
      status: new PrismaSystemStatusRepository(prisma),
      clock,
    }),
    forRequest(supabase) {
      const gateway = new SupabaseAuthGateway(supabase, logger);
      const placeholder =
        placeholderCode !== undefined && admin
          ? new PlaceholderPhoneSignIn({
              code: placeholderCode,
              accounts: new SupabasePhoneAccountAdmin(admin, logger),
              roles: userRoles,
              gateway,
              logger,
              betaList: betaListGate,
            })
          : undefined;
      return {
        phoneOtp: new PhoneOtpService({ gateway, rateLimiter, logger, placeholder }),
        staffAuth: new StaffAuthService({ gateway, invites, rateLimiter, logger, signIns }),
        mfa: new MfaService({ gateway, rateLimiter, signIns }),
        signOut: () => gateway.signOut(),
      };
    },
  };
}

/**
 * The placeholder sign-in code, only while SMS is off: it needs the service-role key (to create
 * accounts) and switches itself off as soon as SEMAPHORE_API_KEY is set, so it cannot outlive
 * the SMS launch by accident.
 */
function placeholderOtpCode(env: ServerEnv, hasAdmin: boolean, logger: Logger): string | undefined {
  if (!env.PLACEHOLDER_OTP_CODE) return undefined;
  if (env.SEMAPHORE_API_KEY) {
    logger.warn("auth.placeholder_ignored", { reason: "SEMAPHORE_API_KEY is set" });
    return undefined;
  }
  if (!hasAdmin) {
    logger.warn("auth.placeholder_ignored", { reason: "SUPABASE_SERVICE_ROLE_KEY is not set" });
    return undefined;
  }
  logger.warn("auth.placeholder_enabled", {});
  return env.PLACEHOLDER_OTP_CODE;
}

function notConfigured(feature: string): AppError {
  return new AppError("INTERNAL", `${feature} are not configured (SUPABASE_SERVICE_ROLE_KEY).`);
}

/** All three VAPID values, or none (Web Push off; in-app and SMS still work). */
function vapidKeys(
  env: ServerEnv,
  logger: Logger,
): { publicKey: string; privateKey: string; subject: string } | null {
  const {
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: subject,
  } = env;
  if (publicKey && privateKey && subject) return { publicKey, privateKey, subject };
  if (publicKey || privateKey || subject) {
    logger.warn("push.disabled", {
      reason: "set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT together",
    });
  }
  return null;
}

/**
 * PayMongo when its secret key is set; the local fake (pays on /dev/pay, signs its own webhooks)
 * only when asked for and never on Vercel production. Without either, checkout offers cash only.
 */
function paymentSetup(
  env: ServerEnv,
  logger: Logger,
): { online: IPaymentGateway | null; webhookSecret: string | undefined; fake: boolean } {
  if (env.PAYMENT_GATEWAY === "fake" && env.VERCEL_ENV !== "production") {
    return {
      online: new FakePaymentGateway({ checkoutBase: "/dev/pay" }),
      // A per-process secret is enough: the fake page signs and this process verifies.
      webhookSecret: env.PAYMONGO_WEBHOOK_SECRET ?? randomBytes(32).toString("hex"),
      fake: true,
    };
  }
  if (!env.PAYMONGO_SECRET_KEY) {
    logger.warn("payments.online_disabled", { reason: "PAYMONGO_SECRET_KEY is not set" });
    return { online: null, webhookSecret: env.PAYMONGO_WEBHOOK_SECRET, fake: false };
  }
  return {
    online: new PayMongoGateway({ secretKey: env.PAYMONGO_SECRET_KEY, logger }),
    webhookSecret: env.PAYMONGO_WEBHOOK_SECRET,
    fake: false,
  };
}

/** Sentry when a valid DSN is set; otherwise errors stay in the logs. */
function errorReporter(env: ServerEnv, logger: Logger): IErrorReporter {
  const target = parseSentryDsn(env.SENTRY_DSN);
  if (!target) {
    if (env.SENTRY_DSN) logger.warn("sentry.disabled", { reason: "SENTRY_DSN is not a valid DSN" });
    return new NoopErrorReporter();
  }
  return new SentryErrorReporter(target, {
    environment: env.SENTRY_ENVIRONMENT ?? env.VERCEL_ENV ?? env.NODE_ENV,
    release: env.APP_VERSION,
    logger,
  });
}

/** PostHog when a project key is set; otherwise nothing is counted. */
function analytics(env: ServerEnv, logger: Logger): IAnalytics {
  return env.POSTHOG_API_KEY
    ? new PostHogAnalytics({ apiKey: env.POSTHOG_API_KEY, host: env.POSTHOG_HOST, logger })
    : new NoopAnalytics();
}

/** Gemini when a key is set; the deterministic fake only when asked for (tests, local demos). */
function menuParser(env: ServerEnv, logger: Logger): IMenuParser {
  // The fake never answers real merchants: it is ignored on Vercel production.
  if (env.MENU_PARSER === "fake" && env.VERCEL_ENV !== "production") return new FakeMenuParser();
  if (env.GEMINI_API_KEY)
    return new GeminiMenuParser({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, logger });
  return new UnconfiguredMenuParser();
}

/**
 * No calling provider is chosen yet (docs/OPEN_QUESTIONS.md), so calls say they aren't switched
 * on. "fake" pretends to connect for local demos and tests, and is ignored on Vercel production.
 */
/** The Google Sheet copy of support messages, or "off" until both settings are present and valid. */
function supportSheet(env: ServerEnv, logger: Logger): ISupportSheet {
  const account = parseServiceAccount(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const sheetId = parseSheetId(env.SUPPORT_SHEET_ID);
  if (!account || !sheetId) {
    if (env.GOOGLE_SERVICE_ACCOUNT_JSON || env.SUPPORT_SHEET_ID) {
      logger.warn("support.sheet_not_configured", {
        account: account !== null,
        sheet: sheetId !== null,
      });
    }
    return new UnconfiguredSupportSheet();
  }
  return new GoogleSheetsSupportSheet({ account, sheetId, tab: env.SUPPORT_SHEET_TAB, logger });
}

function callBridge(env: ServerEnv): ICallBridge {
  if (env.CALL_BRIDGE === "fake" && env.VERCEL_ENV !== "production") return new FakeCallBridge();
  return new UnconfiguredCallBridge();
}

let container: Container | undefined;

/** Returns the process-wide container, created on first use. */
export function getContainer(): Container {
  if (!container) {
    const created = createContainer(getServerEnv());
    // Unexpected 500s also go to the error tracker (scrubbed), never blocking the response.
    onUnexpectedError((error, meta) => {
      void created.errors.reportServer(error, { requestId: meta.requestId });
    });
    container = created;
  }
  return container;
}
