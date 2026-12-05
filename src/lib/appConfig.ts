export type AppKey = "buyer" | "seller" | "partner";
export type RolloutMode = "none" | "testing" | "all";

export const APP_KEYS: readonly AppKey[] = ["buyer", "seller", "partner"];

export const APP_LABELS: Record<AppKey, string> = {
  buyer: "Buyer App (शेतकरी)",
  seller: "Seller App (कृषी दुकाने)",
  partner: "Partner App (डिलिव्हरी रायडर्स)",
};

export interface AppSpecificSettings {
  setting_key: AppKey;
  app_label: string;
  min_android_version: string;
  latest_android_version: string;
  min_ios_version: string;
  latest_ios_version: string;
  android_store_url: string;
  ios_store_url: string;
  update_title: string;
  update_notes: string;
  update_rollout_mode: RolloutMode;
  rollout_percentage: number;
  test_user_ids: string[];
  test_phones: string[];
  test_emails: string[];
  test_force_update: boolean;
  force_update: boolean;
  maintenance_mode: boolean;
  maintenance_message: string;
  maintenance_ends_at: string | null;
  updated_at?: string;
}

export interface ThemeModeStyle {
  bg_color: string;
  card_bg_color: string;
  border_color: string;
  heading_color: string;
  text_color: string;
  muted_text_color: string;
  accent_color: string;
  font_size_px: number;
  card_radius_px: number;
}

export interface UiThemeConfig {
  light: ThemeModeStyle;
  dark: ThemeModeStyle;
}

export const DEFAULT_UI_THEME_CONFIG: UiThemeConfig = {
  light: {
    bg_color: "#f4f7f3",
    card_bg_color: "#ffffff",
    border_color: "#e2e8f0",
    heading_color: "#0f172a",
    text_color: "#1e293b",
    muted_text_color: "#64748b",
    accent_color: "#14532d",
    font_size_px: 14,
    card_radius_px: 16,
  },
  dark: {
    bg_color: "#09130d",
    card_bg_color: "#112018",
    border_color: "#21382a",
    heading_color: "#f1f7f3",
    text_color: "#cfe3d5",
    muted_text_color: "#93b09c",
    accent_color: "#8bc34a",
    font_size_px: 14,
    card_radius_px: 16,
  },
};

export interface GlobalSystemSettings {
  setting_key: "default";
  min_android_version: string;
  latest_android_version: string;
  min_ios_version: string;
  latest_ios_version: string;
  force_update: boolean;
  maintenance_mode: boolean;
  maintenance_message: string;
  maintenance_ends_at: string | null;
  gst_percentage: number;
  currency_code: string;
  currency_symbol: string;
  supported_languages: string[];
  notification_templates: {
    order_confirmed: string;
    rider_assigned: string;
    order_delivered: string;
  };
  terms_text: string;
  privacy_policy_text: string;
  faqs: Array<{ q: string; a: string }>;
  integration_providers: {
    maps_provider: string;
    sms_provider: string;
    payment_gateway: string;
  };
  ui_theme_config?: UiThemeConfig;
  updated_at?: string;
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalSystemSettings = {
  setting_key: "default",
  min_android_version: "1.0.0",
  latest_android_version: "1.2.0",
  min_ios_version: "1.0.0",
  latest_ios_version: "1.2.0",
  force_update: false,
  maintenance_mode: false,
  maintenance_message: "Scheduled maintenance in progress. We will be back shortly.",
  maintenance_ends_at: null,
  gst_percentage: 5,
  currency_code: "INR",
  currency_symbol: "₹",
  supported_languages: ["en", "mr", "hi"],
  notification_templates: {
    order_confirmed: "Your Me-Kisan OS order {{code}} is confirmed!",
    rider_assigned: "Partner {{rider}} is on the way.",
    order_delivered: "Order {{code}} delivered safely.",
  },
  terms_text:
    "Me-Kisan OS Platform Terms & Conditions apply across Buyer, Seller and Delivery Partners.",
  privacy_policy_text:
    "Me-Kisan OS protects farmer, merchant and delivery partner data strictly under Indian IT rules.",
  faqs: [
    {
      q: "Return policy duration?",
      a: "7 days with photo proof for damaged, wrong, or missing items.",
    },
  ],
  integration_providers: {
    maps_provider: "Carto + OpenStreetMap",
    sms_provider: "Supabase OTP / MSG91",
    payment_gateway: "Razorpay Live",
  },
  ui_theme_config: DEFAULT_UI_THEME_CONFIG,
};

export function createDefaultAppSettings(
  appKey: AppKey,
  fallbackGlobal?: Partial<GlobalSystemSettings>
): AppSpecificSettings {
  return {
    setting_key: appKey,
    app_label: APP_LABELS[appKey],
    min_android_version: String(fallbackGlobal?.min_android_version || "1.0.0"),
    latest_android_version: String(fallbackGlobal?.latest_android_version || "1.2.0"),
    min_ios_version: String(fallbackGlobal?.min_ios_version || "1.0.0"),
    latest_ios_version: String(fallbackGlobal?.latest_ios_version || "1.2.0"),
    android_store_url: "",
    ios_store_url: "",
    update_title: `New ${APP_LABELS[appKey].split(" ")[0]} App Update`,
    update_notes: "Performance improvements, bug fixes, and latest features.",
    update_rollout_mode: "all",
    rollout_percentage: 100,
    test_user_ids: [],
    test_phones: [],
    test_emails: [],
    test_force_update: false,
    force_update: Boolean(fallbackGlobal?.force_update ?? false),
    maintenance_mode: Boolean(fallbackGlobal?.maintenance_mode ?? false),
    maintenance_message: String(
      fallbackGlobal?.maintenance_message || "Scheduled maintenance in progress."
    ),
    maintenance_ends_at: fallbackGlobal?.maintenance_ends_at ?? null,
  };
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? "").trim())
    .filter(Boolean);
}

export function normalizePhoneDigits(phone: string | null | undefined): string {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function normalizeThemeMode(
  raw: unknown,
  fallback: ThemeModeStyle
): ThemeModeStyle {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const safeHex = (v: unknown, def: string) => {
    const s = String(v || "").trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : def;
  };
  const fontRaw = Number(obj.font_size_px ?? fallback.font_size_px);
  const radRaw = Number(obj.card_radius_px ?? fallback.card_radius_px);
  return {
    bg_color: safeHex(obj.bg_color, fallback.bg_color),
    card_bg_color: safeHex(obj.card_bg_color, fallback.card_bg_color),
    border_color: safeHex(obj.border_color, fallback.border_color),
    heading_color: safeHex(obj.heading_color, fallback.heading_color),
    text_color: safeHex(obj.text_color, fallback.text_color),
    muted_text_color: safeHex(obj.muted_text_color, fallback.muted_text_color),
    accent_color: safeHex(obj.accent_color, fallback.accent_color),
    font_size_px: Number.isFinite(fontRaw) ? Math.max(11, Math.min(20, Math.round(fontRaw))) : fallback.font_size_px,
    card_radius_px: Number.isFinite(radRaw) ? Math.max(4, Math.min(28, Math.round(radRaw))) : fallback.card_radius_px,
  };
}

export function normalizeUiThemeConfig(raw: unknown): UiThemeConfig {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    light: normalizeThemeMode(obj.light, DEFAULT_UI_THEME_CONFIG.light),
    dark: normalizeThemeMode(obj.dark, DEFAULT_UI_THEME_CONFIG.dark),
  };
}

export function normalizeGlobalSettings(
  raw: Record<string, unknown> | null | undefined
): GlobalSystemSettings {
  const d = DEFAULT_GLOBAL_SETTINGS;
  const templatesRaw = (raw?.notification_templates || {}) as Record<string, unknown>;
  const providersRaw = (raw?.integration_providers || {}) as Record<string, unknown>;

  return {
    setting_key: "default",
    min_android_version: String(raw?.min_android_version || d.min_android_version),
    latest_android_version: String(raw?.latest_android_version || d.latest_android_version),
    min_ios_version: String(raw?.min_ios_version || d.min_ios_version),
    latest_ios_version: String(raw?.latest_ios_version || d.latest_ios_version),
    force_update: Boolean(raw?.force_update ?? d.force_update),
    maintenance_mode: Boolean(raw?.maintenance_mode ?? d.maintenance_mode),
    maintenance_message: String(raw?.maintenance_message || d.maintenance_message),
    maintenance_ends_at: raw?.maintenance_ends_at ? String(raw.maintenance_ends_at) : null,
    gst_percentage: Math.max(0, Math.min(28, Number(raw?.gst_percentage ?? d.gst_percentage))),
    currency_code: String(raw?.currency_code || d.currency_code),
    currency_symbol: String(raw?.currency_symbol || d.currency_symbol),
    supported_languages: Array.isArray(raw?.supported_languages)
      ? toStringArray(raw.supported_languages)
      : d.supported_languages,
    notification_templates: {
      order_confirmed: String(
        templatesRaw.order_confirmed || d.notification_templates.order_confirmed
      ),
      rider_assigned: String(
        templatesRaw.rider_assigned || d.notification_templates.rider_assigned
      ),
      order_delivered: String(
        templatesRaw.order_delivered || d.notification_templates.order_delivered
      ),
    },
    terms_text: String(raw?.terms_text || d.terms_text),
    privacy_policy_text: String(raw?.privacy_policy_text || d.privacy_policy_text),
    faqs:
      Array.isArray(raw?.faqs) && raw.faqs.length > 0
        ? (raw.faqs as Array<{ q: string; a: string }>)
        : d.faqs,
    integration_providers: {
      maps_provider: String(providersRaw.maps_provider || d.integration_providers.maps_provider),
      sms_provider: String(providersRaw.sms_provider || d.integration_providers.sms_provider),
      payment_gateway: String(
        providersRaw.payment_gateway || d.integration_providers.payment_gateway
      ),
    },
    ui_theme_config: normalizeUiThemeConfig(raw?.ui_theme_config),
    updated_at: raw?.updated_at ? String(raw.updated_at) : undefined,
  };
}

export function normalizeAppSettings(
  appKey: AppKey,
  raw: Record<string, unknown> | null | undefined,
  fallbackGlobal?: Partial<GlobalSystemSettings>
): AppSpecificSettings {
  const base = createDefaultAppSettings(appKey, fallbackGlobal);
  const rawMode = String(raw?.update_rollout_mode || base.update_rollout_mode);
  const rolloutMode: RolloutMode =
    rawMode === "none" || rawMode === "testing" || rawMode === "all" ? rawMode : "all";
  const forceUpdate = Boolean(raw?.force_update ?? base.force_update);

  return {
    setting_key: appKey,
    app_label: String(raw?.app_label || base.app_label),
    min_android_version: String(raw?.min_android_version || base.min_android_version),
    latest_android_version: String(raw?.latest_android_version || base.latest_android_version),
    min_ios_version: String(raw?.min_ios_version || base.min_ios_version),
    latest_ios_version: String(raw?.latest_ios_version || base.latest_ios_version),
    android_store_url: String(raw?.android_store_url || ""),
    ios_store_url: String(raw?.ios_store_url || ""),
    update_title: String(raw?.update_title || base.update_title),
    update_notes: String(raw?.update_notes ?? base.update_notes),
    update_rollout_mode: forceUpdate ? "all" : rolloutMode,
    rollout_percentage: Math.max(
      0,
      Math.min(100, Math.round(Number(raw?.rollout_percentage ?? base.rollout_percentage)))
    ),
    test_user_ids: toStringArray(raw?.test_user_ids),
    test_phones: toStringArray(raw?.test_phones).map(normalizePhoneDigits).filter(Boolean),
    test_emails: toStringArray(raw?.test_emails).map((e) => e.toLowerCase()),
    test_force_update: Boolean(raw?.test_force_update ?? false),
    force_update: forceUpdate,
    maintenance_mode: Boolean(raw?.maintenance_mode ?? base.maintenance_mode),
    maintenance_message: String(raw?.maintenance_message || base.maintenance_message),
    maintenance_ends_at: raw?.maintenance_ends_at ? String(raw.maintenance_ends_at) : null,
    updated_at: raw?.updated_at ? String(raw.updated_at) : undefined,
  };
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    String(v || "0")
      .trim()
      .replace(/^v/i, "")
      .split(".")
      .map((part) => {
        const num = parseInt(part.replace(/[^0-9]/g, ""), 10);
        return Number.isFinite(num) ? num : 0;
      });
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export function deterministicRolloutBucket(identifier: string): number {
  const input = identifier.trim().toLowerCase();
  if (!input) return 99;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 100;
}

export interface ClientAppEvaluation {
  app: AppKey;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maintenanceEndsAt: string | null;
  updateAvailable: boolean;
  isForceUpdate: boolean;
  rolloutMode: RolloutMode;
  isTesterEligible: boolean;
  currentVersion: string | null;
  minVersion: string;
  latestVersion: string;
  storeUrl: string;
  updateTitle: string;
  updateNotes: string;
}

export function evaluateAppConfigForClient(params: {
  appSettings: AppSpecificSettings;
  globalSettings: GlobalSystemSettings;
  platform?: "android" | "ios";
  currentVersion?: string | null;
  userId?: string | null;
  phone?: string | null;
  email?: string | null;
}): ClientAppEvaluation {
  const { appSettings, globalSettings } = params;
  const platform = params.platform === "ios" ? "ios" : "android";
  const minVersion =
    platform === "ios" ? appSettings.min_ios_version : appSettings.min_android_version;
  const latestVersion =
    platform === "ios" ? appSettings.latest_ios_version : appSettings.latest_android_version;
  const storeUrl =
    platform === "ios" ? appSettings.ios_store_url : appSettings.android_store_url;

  const globalMaintenance = Boolean(globalSettings.maintenance_mode);
  const appMaintenance = Boolean(appSettings.maintenance_mode);
  const maintenanceMode = globalMaintenance || appMaintenance;
  const maintenanceMessage = appMaintenance
    ? appSettings.maintenance_message
    : globalSettings.maintenance_message;
  const maintenanceEndsAt = appMaintenance
    ? appSettings.maintenance_ends_at
    : globalSettings.maintenance_ends_at;

  const currentVersion = params.currentVersion?.trim() || null;
  const isOutdatedFromLatest = currentVersion
    ? compareSemver(currentVersion, latestVersion) < 0
    : true;
  const isBelowMin = currentVersion ? compareSemver(currentVersion, minVersion) < 0 : false;

  // Mandatory Force Update applies to ALL users immediately, overriding limited testing
  if (appSettings.force_update) {
    return {
      app: appSettings.setting_key,
      maintenanceMode,
      maintenanceMessage,
      maintenanceEndsAt,
      updateAvailable: isOutdatedFromLatest || isBelowMin,
      isForceUpdate: isOutdatedFromLatest || isBelowMin,
      rolloutMode: "all",
      isTesterEligible: true,
      currentVersion,
      minVersion,
      latestVersion,
      storeUrl,
      updateTitle: appSettings.update_title,
      updateNotes: appSettings.update_notes,
    };
  }

  if (appSettings.update_rollout_mode === "none") {
    return {
      app: appSettings.setting_key,
      maintenanceMode,
      maintenanceMessage,
      maintenanceEndsAt,
      updateAvailable: false,
      isForceUpdate: false,
      rolloutMode: "none",
      isTesterEligible: false,
      currentVersion,
      minVersion,
      latestVersion,
      storeUrl,
      updateTitle: appSettings.update_title,
      updateNotes: appSettings.update_notes,
    };
  }

  if (appSettings.update_rollout_mode === "testing") {
    const uid = String(params.userId || "").trim().toLowerCase();
    const phoneDigits = normalizePhoneDigits(params.phone);
    const emailLower = String(params.email || "").trim().toLowerCase();

    const matchesUid = Boolean(
      uid && appSettings.test_user_ids.some((id) => id.toLowerCase() === uid)
    );
    const matchesPhone = Boolean(
      phoneDigits && appSettings.test_phones.some((p) => normalizePhoneDigits(p) === phoneDigits)
    );
    const matchesEmail = Boolean(
      emailLower && appSettings.test_emails.some((e) => e.toLowerCase() === emailLower)
    );

    const bucketKey = uid || phoneDigits || emailLower;
    const matchesPct =
      appSettings.rollout_percentage >= 100 ||
      (appSettings.rollout_percentage > 0 &&
        Boolean(bucketKey) &&
        deterministicRolloutBucket(bucketKey) < appSettings.rollout_percentage);

    const isTester = matchesUid || matchesPhone || matchesEmail || matchesPct;

    return {
      app: appSettings.setting_key,
      maintenanceMode,
      maintenanceMessage,
      maintenanceEndsAt,
      updateAvailable: isTester ? isOutdatedFromLatest || isBelowMin : false,
      isForceUpdate: isTester
        ? Boolean(appSettings.test_force_update && (isOutdatedFromLatest || isBelowMin)) ||
          isBelowMin
        : false,
      rolloutMode: "testing",
      isTesterEligible: isTester,
      currentVersion,
      minVersion,
      latestVersion,
      storeUrl,
      updateTitle: appSettings.update_title,
      updateNotes: appSettings.update_notes,
    };
  }

  // General release ('all') without global force_update flag
  return {
    app: appSettings.setting_key,
    maintenanceMode,
    maintenanceMessage,
    maintenanceEndsAt,
    updateAvailable: isOutdatedFromLatest || isBelowMin,
    isForceUpdate: isBelowMin,
    rolloutMode: "all",
    isTesterEligible: true,
    currentVersion,
    minVersion,
    latestVersion,
    storeUrl,
    updateTitle: appSettings.update_title,
    updateNotes: appSettings.update_notes,
  };
}
