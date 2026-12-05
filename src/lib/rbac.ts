export type AdminRole =
  | "super_admin"
  | "city_manager"
  | "support_agent"
  | "finance"
  | "marketing";

export type AdminSectionId =
  | "dashboard"
  | "orders"
  | "vendors"
  | "riders"
  | "customers"
  | "marketing"
  | "notifications"
  | "finance"
  | "zones"
  | "support"
  | "analytics"
  | "rbac"
  | "settings";

export const ALL_ADMIN_ROLES: AdminRole[] = [
  "super_admin",
  "city_manager",
  "support_agent",
  "finance",
  "marketing",
];

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  city_manager: "City Manager",
  support_agent: "Support Agent",
  finance: "Finance",
  marketing: "Marketing",
};

export const ROLE_PERMISSIONS: Record<AdminRole, AdminSectionId[]> = {
  super_admin: [
    "dashboard",
    "orders",
    "vendors",
    "riders",
    "customers",
    "marketing",
    "notifications",
    "finance",
    "zones",
    "support",
    "analytics",
    "rbac",
    "settings",
  ],
  city_manager: [
    "dashboard",
    "orders",
    "vendors",
    "riders",
    "notifications",
    "zones",
    "support",
    "analytics",
  ],
  support_agent: ["dashboard", "orders", "customers", "notifications", "support"],
  finance: ["dashboard", "orders", "finance", "support", "analytics"],
  marketing: ["dashboard", "customers", "marketing", "notifications", "analytics"],
};

export function isValidAdminRole(value: unknown): value is AdminRole {
  return typeof value === "string" && (ALL_ADMIN_ROLES as string[]).includes(value);
}

export function getEffectivePermissions(
  role: AdminRole,
  customPermissions?: string[] | null
): AdminSectionId[] {
  if (role === "super_admin") {
    return ROLE_PERMISSIONS.super_admin;
  }
  if (Array.isArray(customPermissions) && customPermissions.length > 0) {
    const valid = customPermissions.filter((s): s is AdminSectionId =>
      ROLE_PERMISSIONS.super_admin.includes(s as AdminSectionId)
    );
    if (valid.length > 0) {
      return valid.includes("dashboard") ? valid : ["dashboard", ...valid];
    }
  }
  return ROLE_PERMISSIONS[role] || [];
}

export function canAccessSection(
  role: AdminRole,
  section: AdminSectionId,
  customPermissions?: string[] | null
): boolean {
  return getEffectivePermissions(role, customPermissions).includes(section);
}
