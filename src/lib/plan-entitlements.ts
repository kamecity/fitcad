import crypto from "node:crypto";
import type { PlanCode } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type CanonicalPlanId =
  | "free"
  | "personal"
  | "basic"
  | "team"
  | "pro"
  | "enterprise";
export type AppMemberRole = "editor" | "viewer" | "admin";

export interface TenantAuditLogEntry {
  id: string;
  timestamp: string;
  actorUserId: string;
  actorEmail: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary: string;
}

export interface TenantPlanControlConfig {
  plan: CanonicalPlanId;
  editorSeats: number;
  viewerSeats: number;
  extraQuotaUnits: number;
  isUnlimitedOverride: boolean;
  memberRoles: Record<string, AppMemberRole>;
  memberFileQuotas: Record<string, number | null>;
  projectFileLimits: Record<string, number | null>;
  defaultMemberFileLimit: number | null;
  defaultProjectFileLimit: number | null;
  sessionRevokedAfter: Record<string, number>;
  suspendedUserIds: Record<string, boolean>;
  auditLogs: TenantAuditLogEntry[];
}

export interface CanonicalPlanSpec {
  id: CanonicalPlanId;
  label: string;
  kana: string;
  initialEditorSeats: number;
  fixedEditorSeats: boolean;
  perEditorFileLimit: number;
  initialTenantTotal: number;
  viewerAllowed: boolean;
  adminOnlyMax: number | null; // 0 = 不可, 1 = 1名まで, null = 無制限
  perUserQuotaAllowed: boolean;
  perProjectQuotaAllowed: boolean;
  imageInsertAllowed: boolean;
  extraQuotaAllowed: boolean;
  foldersAllowed: boolean;
  memberManageAllowed: boolean;
  forceLogoutFreezeAllowed: boolean;
  microsoftAuthAllowed: boolean;
  modelShareAllowed: boolean;
  shareManagementAllowed: boolean;
  auditLogAllowed: boolean;
  auditLogRetentionDays: number;
  auditLogExportAllowed: boolean;
  revisionNormalMaxCount: number;
  revisionNormalRetentionDays: number;
  revisionProtectedMaxCount: number | null;
  sharePolicyAllowed: boolean;
  shareMaxExpiresDays: number;
  showsAds: boolean;
}

export const CANONICAL_PLAN_IDS: CanonicalPlanId[] = [
  "free",
  "personal",
  "basic",
  "team",
  "pro",
  "enterprise",
];

export const CANONICAL_PLAN_SPECS: Record<CanonicalPlanId, CanonicalPlanSpec> = {
  free: {
    id: "free",
    label: "Free",
    kana: "フリー",
    initialEditorSeats: 1,
    fixedEditorSeats: false,
    perEditorFileLimit: 5,
    initialTenantTotal: 5,
    viewerAllowed: false,
    adminOnlyMax: 0,
    perUserQuotaAllowed: false,
    perProjectQuotaAllowed: false,
    imageInsertAllowed: false,
    extraQuotaAllowed: false,
    foldersAllowed: false,
    memberManageAllowed: false,
    forceLogoutFreezeAllowed: false,
    microsoftAuthAllowed: false,
    modelShareAllowed: false,
    shareManagementAllowed: false,
    auditLogAllowed: false,
    auditLogRetentionDays: 0,
    auditLogExportAllowed: false,
    revisionNormalMaxCount: 3,
    revisionNormalRetentionDays: 7,
    revisionProtectedMaxCount: 0,
    sharePolicyAllowed: false,
    shareMaxExpiresDays: 30,
    showsAds: true,
  },
  personal: {
    id: "personal",
    label: "Personal",
    kana: "パーソナル",
    initialEditorSeats: 1,
    fixedEditorSeats: true,
    perEditorFileLimit: 30,
    initialTenantTotal: 30,
    viewerAllowed: false,
    adminOnlyMax: 0,
    perUserQuotaAllowed: false,
    perProjectQuotaAllowed: false,
    imageInsertAllowed: true,
    extraQuotaAllowed: true,
    foldersAllowed: true,
    memberManageAllowed: false,
    forceLogoutFreezeAllowed: false,
    microsoftAuthAllowed: false,
    modelShareAllowed: true,
    shareManagementAllowed: false,
    auditLogAllowed: false,
    auditLogRetentionDays: 0,
    auditLogExportAllowed: false,
    revisionNormalMaxCount: 5,
    revisionNormalRetentionDays: 30,
    revisionProtectedMaxCount: 1,
    sharePolicyAllowed: false,
    shareMaxExpiresDays: 90,
    showsAds: false,
  },
  basic: {
    id: "basic",
    label: "Basic",
    kana: "ベーシック",
    initialEditorSeats: 2,
    fixedEditorSeats: false,
    perEditorFileLimit: 100,
    initialTenantTotal: 200,
    viewerAllowed: true,
    adminOnlyMax: 0,
    perUserQuotaAllowed: true,
    perProjectQuotaAllowed: false,
    imageInsertAllowed: true,
    extraQuotaAllowed: true,
    foldersAllowed: true,
    memberManageAllowed: true,
    forceLogoutFreezeAllowed: false,
    microsoftAuthAllowed: false,
    modelShareAllowed: true,
    shareManagementAllowed: false,
    auditLogAllowed: false,
    auditLogRetentionDays: 0,
    auditLogExportAllowed: false,
    revisionNormalMaxCount: 10,
    revisionNormalRetentionDays: 30,
    revisionProtectedMaxCount: 2,
    sharePolicyAllowed: false,
    shareMaxExpiresDays: 90,
    showsAds: false,
  },
  team: {
    id: "team",
    label: "Team",
    kana: "チーム",
    initialEditorSeats: 10,
    fixedEditorSeats: false,
    perEditorFileLimit: 200,
    initialTenantTotal: 2000,
    viewerAllowed: true,
    adminOnlyMax: 1,
    perUserQuotaAllowed: true,
    perProjectQuotaAllowed: true,
    imageInsertAllowed: true,
    extraQuotaAllowed: true,
    foldersAllowed: true,
    memberManageAllowed: true,
    forceLogoutFreezeAllowed: true,
    microsoftAuthAllowed: true,
    modelShareAllowed: true,
    shareManagementAllowed: true,
    auditLogAllowed: false,
    auditLogRetentionDays: 0,
    auditLogExportAllowed: false,
    revisionNormalMaxCount: 20,
    revisionNormalRetentionDays: 90,
    revisionProtectedMaxCount: 5,
    sharePolicyAllowed: true,
    shareMaxExpiresDays: 90,
    showsAds: false,
  },
  pro: {
    id: "pro",
    label: "Pro",
    kana: "プロ",
    initialEditorSeats: 30,
    fixedEditorSeats: false,
    perEditorFileLimit: 300,
    initialTenantTotal: 9000,
    viewerAllowed: true,
    adminOnlyMax: null,
    perUserQuotaAllowed: true,
    perProjectQuotaAllowed: true,
    imageInsertAllowed: true,
    extraQuotaAllowed: true,
    foldersAllowed: true,
    memberManageAllowed: true,
    forceLogoutFreezeAllowed: true,
    microsoftAuthAllowed: true,
    modelShareAllowed: true,
    shareManagementAllowed: true,
    auditLogAllowed: true,
    auditLogRetentionDays: 365,
    auditLogExportAllowed: true,
    revisionNormalMaxCount: 30,
    revisionNormalRetentionDays: 180,
    revisionProtectedMaxCount: 10,
    sharePolicyAllowed: true,
    shareMaxExpiresDays: 180,
    showsAds: false,
  },
  enterprise: {
    id: "enterprise",
    label: "Enterprise",
    kana: "エンタープライズ",
    initialEditorSeats: 50,
    fixedEditorSeats: false,
    perEditorFileLimit: 500,
    initialTenantTotal: 25000,
    viewerAllowed: true,
    adminOnlyMax: null,
    perUserQuotaAllowed: true,
    perProjectQuotaAllowed: true,
    imageInsertAllowed: true,
    extraQuotaAllowed: true,
    foldersAllowed: true,
    memberManageAllowed: true,
    forceLogoutFreezeAllowed: true,
    microsoftAuthAllowed: true,
    modelShareAllowed: true,
    shareManagementAllowed: true,
    auditLogAllowed: true,
    auditLogRetentionDays: 1095,
    auditLogExportAllowed: true,
    revisionNormalMaxCount: 50,
    revisionNormalRetentionDays: 365,
    revisionProtectedMaxCount: 30,
    sharePolicyAllowed: true,
    shareMaxExpiresDays: 180,
    showsAds: false,
  },
};

export const APP_MEMBER_ROLE_LABELS: Record<AppMemberRole, string> = {
  editor: "編集",
  viewer: "閲覧",
  admin: "管理専用",
};

export function isCanonicalPlanId(val: unknown): val is CanonicalPlanId {
  return (
    val === "free" ||
    val === "personal" ||
    val === "basic" ||
    val === "team" ||
    val === "pro" ||
    val === "enterprise"
  );
}

export function isAppMemberRole(val: unknown): val is AppMemberRole {
  return val === "editor" || val === "viewer" || val === "admin";
}

export function deriveCanonicalPlanFromPlanCode(
  planCode?: string | null
): CanonicalPlanId {
  switch (planCode) {
    case "PERSONAL_FREE":
    case "CORP_FREE":
    case "trial":
    case "Trial":
      return "free";
    case "PERSONAL_MINI":
    case "CORP_MINI":
    case "PERSONAL_ADFREE":
    case "mini":
    case "Mini":
      return "personal";
    case "PERSONAL_BASIC":
    case "CORP_BASIC":
      return "basic";
    case "CORP_STANDARD":
      return "team";
    case "PERSONAL_PRO":
    case "CORP_PRO":
      return "pro";
    case "PERSONAL_MAX":
    case "enterprise":
    case "Enterprise":
      return "enterprise";
    default:
      return "free";
  }
}

export function mapCanonicalPlanToLegacyPlanCode(
  plan: CanonicalPlanId
): PlanCode {
  switch (plan) {
    case "free":
      return "CORP_FREE";
    case "personal":
      return "PERSONAL_MINI";
    case "basic":
      return "CORP_BASIC";
    case "team":
      return "CORP_STANDARD";
    case "pro":
      return "CORP_PRO";
    case "enterprise":
      return "PERSONAL_MAX";
  }
}

function asPlainObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export interface TenantPlanControlInput {
  planCode?: string | null;
  seatLimit?: number | null;
  quotaMaxDrawings?: number | null;
  featureFlags?: unknown;
}

export function readTenantPlanControl(
  tenant: TenantPlanControlInput
): TenantPlanControlConfig {
  const root = asPlainObject(tenant.featureFlags);
  const raw = asPlainObject(root.planControl);

  const plan: CanonicalPlanId = isCanonicalPlanId(raw.plan)
    ? raw.plan
    : deriveCanonicalPlanFromPlanCode(tenant.planCode);
  const spec = CANONICAL_PLAN_SPECS[plan];

  const rawEditorSeats =
    typeof raw.editorSeats === "number" && Number.isFinite(raw.editorSeats)
      ? Math.max(1, Math.floor(raw.editorSeats))
      : typeof tenant.seatLimit === "number" &&
          Number.isFinite(tenant.seatLimit) &&
          tenant.seatLimit >= spec.initialEditorSeats
        ? Math.floor(tenant.seatLimit)
        : spec.initialEditorSeats;

  const editorSeats = spec.fixedEditorSeats ? 1 : rawEditorSeats;

  const viewerSeats =
    typeof raw.viewerSeats === "number" && Number.isFinite(raw.viewerSeats)
      ? Math.max(0, Math.floor(raw.viewerSeats))
      : 0;

  const extraQuotaUnits =
    typeof raw.extraQuotaUnits === "number" &&
    Number.isFinite(raw.extraQuotaUnits)
      ? Math.max(0, Math.floor(raw.extraQuotaUnits))
      : 0;

  const hasLegacyUnlimitedDrawings =
    typeof tenant.quotaMaxDrawings === "number" &&
    tenant.quotaMaxDrawings >= 999999;

  const isUnlimitedOverride =
    typeof raw.isUnlimitedOverride === "boolean"
      ? raw.isUnlimitedOverride
      : hasLegacyUnlimitedDrawings;

  const rawRoles = asPlainObject(raw.memberRoles);
  const memberRoles: Record<string, AppMemberRole> = {};
  for (const [k, v] of Object.entries(rawRoles)) {
    if (isAppMemberRole(v)) {
      memberRoles[k] = v;
    }
  }

  const rawQuotas = asPlainObject(raw.memberFileQuotas);
  const memberFileQuotas: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(rawQuotas)) {
    if (v === null) {
      memberFileQuotas[k] = null;
    } else if (typeof v === "number" && Number.isFinite(v) && v > 0) {
      memberFileQuotas[k] = Math.floor(v);
    }
  }

  const rawProjLimits = asPlainObject(raw.projectFileLimits);
  const projectFileLimits: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(rawProjLimits)) {
    if (v === null) {
      projectFileLimits[k] = null;
    } else if (typeof v === "number" && Number.isFinite(v) && v > 0) {
      projectFileLimits[k] = Math.floor(v);
    }
  }

  const defaultMemberFileLimit =
    typeof raw.defaultMemberFileLimit === "number" &&
    Number.isFinite(raw.defaultMemberFileLimit) &&
    raw.defaultMemberFileLimit > 0
      ? Math.floor(raw.defaultMemberFileLimit)
      : null;

  const defaultProjectFileLimit =
    typeof raw.defaultProjectFileLimit === "number" &&
    Number.isFinite(raw.defaultProjectFileLimit) &&
    raw.defaultProjectFileLimit > 0
      ? Math.floor(raw.defaultProjectFileLimit)
      : null;

  const rawRevoked = asPlainObject(raw.sessionRevokedAfter);
  const sessionRevokedAfter: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawRevoked)) {
    if (typeof v === "number" && Number.isFinite(v) && v > 0) {
      sessionRevokedAfter[k] = Math.floor(v);
    }
  }

  const rawSuspended = asPlainObject(raw.suspendedUserIds);
  const suspendedUserIds: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(rawSuspended)) {
    if (v === true) {
      suspendedUserIds[k] = true;
    }
  }

  const auditLogs: TenantAuditLogEntry[] = Array.isArray(raw.auditLogs)
    ? (raw.auditLogs as TenantAuditLogEntry[])
        .filter((e) => Boolean(e) && typeof e === "object" && typeof e.id === "string")
        .slice(0, 500)
    : [];

  return {
    plan,
    editorSeats,
    viewerSeats,
    extraQuotaUnits,
    isUnlimitedOverride,
    memberRoles,
    memberFileQuotas,
    projectFileLimits,
    defaultMemberFileLimit,
    defaultProjectFileLimit,
    sessionRevokedAfter,
    suspendedUserIds,
    auditLogs,
  };
}

export function calculateTenantFileLimit(
  config: TenantPlanControlConfig
): number | null {
  if (config.isUnlimitedOverride) {
    return null;
  }
  const spec = CANONICAL_PLAN_SPECS[config.plan];
  const effectiveEditorSeats = spec.fixedEditorSeats
    ? 1
    : Math.max(1, config.editorSeats);
  const effectiveExtraUnits = Math.max(0, config.extraQuotaUnits);
  // 閲覧ユーザー（viewerSeats）はファイル上限枠を増やさない
  return (effectiveEditorSeats + effectiveExtraUnits) * spec.perEditorFileLimit;
}

export interface EffectivePlanEntitlements {
  config: TenantPlanControlConfig;
  spec: CanonicalPlanSpec;
  tenantFileLimit: number | null;
  isUnlimitedOverride: boolean;
  foldersAllowed: boolean;
  viewerAllowed: boolean;
  adminOnlyMax: number | null;
  perUserQuotaAllowed: boolean;
  perProjectQuotaAllowed: boolean;
  imageInsertAllowed: boolean;
  extraQuotaAllowed: boolean;
  memberManageAllowed: boolean;
  forceLogoutFreezeAllowed: boolean;
  microsoftAuthAllowed: boolean;
  modelShareAllowed: boolean;
  shareManagementAllowed: boolean;
  auditLogAllowed: boolean;
  auditLogRetentionDays: number;
  auditLogExportAllowed: boolean;
  revisionNormalMaxCount: number;
  revisionNormalRetentionDays: number;
  revisionProtectedMaxCount: number | null;
  sharePolicyAllowed: boolean;
  shareMaxExpiresDays: number;
  bulkExportAllowed: true;
  singleShareAllowed: true;
  multiLanguageAllowed: true;
}

export function resolveEffectivePlanEntitlements(
  tenant: TenantPlanControlInput
): EffectivePlanEntitlements {
  const config = readTenantPlanControl(tenant);
  const spec = CANONICAL_PLAN_SPECS[config.plan];

  if (config.isUnlimitedOverride) {
    return {
      config,
      spec,
      tenantFileLimit: null,
      isUnlimitedOverride: true,
      foldersAllowed: true,
      viewerAllowed: true,
      adminOnlyMax: null,
      perUserQuotaAllowed: true,
      perProjectQuotaAllowed: true,
      imageInsertAllowed: true,
      extraQuotaAllowed: true,
      memberManageAllowed: true,
      forceLogoutFreezeAllowed: true,
      microsoftAuthAllowed: true,
      modelShareAllowed: true,
      shareManagementAllowed: true,
      auditLogAllowed: true,
      auditLogRetentionDays: 1095,
      auditLogExportAllowed: true,
      revisionNormalMaxCount: 50,
      revisionNormalRetentionDays: 365,
      revisionProtectedMaxCount: null,
      sharePolicyAllowed: true,
      shareMaxExpiresDays: 365,
      bulkExportAllowed: true,
      singleShareAllowed: true,
      multiLanguageAllowed: true,
    };
  }

  return {
    config,
    spec,
    tenantFileLimit: calculateTenantFileLimit(config),
    isUnlimitedOverride: false,
    foldersAllowed: spec.foldersAllowed,
    viewerAllowed: spec.viewerAllowed,
    adminOnlyMax: spec.adminOnlyMax,
    perUserQuotaAllowed: spec.perUserQuotaAllowed,
    perProjectQuotaAllowed: spec.perProjectQuotaAllowed,
    imageInsertAllowed: spec.imageInsertAllowed,
    extraQuotaAllowed: spec.extraQuotaAllowed,
    memberManageAllowed: spec.memberManageAllowed,
    forceLogoutFreezeAllowed: spec.forceLogoutFreezeAllowed,
    microsoftAuthAllowed: spec.microsoftAuthAllowed,
    modelShareAllowed: spec.modelShareAllowed,
    shareManagementAllowed: spec.shareManagementAllowed,
    auditLogAllowed: spec.auditLogAllowed,
    auditLogRetentionDays: spec.auditLogRetentionDays,
    auditLogExportAllowed: spec.auditLogExportAllowed,
    revisionNormalMaxCount: spec.revisionNormalMaxCount,
    revisionNormalRetentionDays: spec.revisionNormalRetentionDays,
    revisionProtectedMaxCount: spec.revisionProtectedMaxCount,
    sharePolicyAllowed: spec.sharePolicyAllowed,
    shareMaxExpiresDays: spec.shareMaxExpiresDays,
    bulkExportAllowed: true,
    singleShareAllowed: true,
    multiLanguageAllowed: true,
  };
}

export function resolveEffectiveAppRole(
  tenant: TenantPlanControlInput,
  user: { id: string; tenantRole?: string | null }
): AppMemberRole {
  const config = readTenantPlanControl(tenant);
  const override = config.memberRoles[user.id];
  if (override) {
    return override;
  }
  if (user.tenantRole === "ADMIN_ONLY") {
    return "admin";
  }
  return "editor";
}

export function resolveUserAllocatedFileLimit(
  tenant: TenantPlanControlInput,
  user: { id: string; allocatedMaxDrawings?: number | null }
): number | null {
  const ent = resolveEffectivePlanEntitlements(tenant);
  if (ent.isUnlimitedOverride || !ent.perUserQuotaAllowed) {
    return null;
  }
  const mapVal = ent.config.memberFileQuotas[user.id];
  if (mapVal !== undefined) {
    return typeof mapVal === "number" && mapVal > 0 ? Math.floor(mapVal) : null;
  }
  if (
    typeof user.allocatedMaxDrawings === "number" &&
    user.allocatedMaxDrawings > 0
  ) {
    return Math.floor(user.allocatedMaxDrawings);
  }
  return null;
}

export function resolveProjectAllocatedFileLimit(
  tenant: TenantPlanControlInput,
  projectId: string | null | undefined
): number | null {
  if (!projectId) return null;
  const ent = resolveEffectivePlanEntitlements(tenant);
  if (ent.isUnlimitedOverride || !ent.perProjectQuotaAllowed) {
    return null;
  }
  const mapVal = ent.config.projectFileLimits[projectId];
  if (typeof mapVal === "number" && Number.isFinite(mapVal) && mapVal > 0) {
    return Math.floor(mapVal);
  }
  return null;
}

export function resolveDefaultMemberFileLimit(
  tenant: TenantPlanControlInput
): number | null {
  const ent = resolveEffectivePlanEntitlements(tenant);
  if (ent.isUnlimitedOverride || !ent.perUserQuotaAllowed) {
    return null;
  }
  return ent.config.defaultMemberFileLimit;
}

export function resolveDefaultProjectFileLimit(
  tenant: TenantPlanControlInput
): number | null {
  const ent = resolveEffectivePlanEntitlements(tenant);
  if (ent.isUnlimitedOverride || !ent.perProjectQuotaAllowed) {
    return null;
  }
  return ent.config.defaultProjectFileLimit;
}

export function isUserSuspendedInTenant(
  tenant: TenantPlanControlInput,
  user: { id: string; isSuspended?: boolean; isActive?: boolean }
): boolean {
  if (user.isSuspended || user.isActive === false) {
    return true;
  }
  const config = readTenantPlanControl(tenant);
  return config.suspendedUserIds[user.id] === true;
}

export function isSessionRevokedForUser(
  tenant: TenantPlanControlInput,
  userId: string,
  sessionIssuedAtSec: number
): boolean {
  const config = readTenantPlanControl(tenant);
  const revokedAfter = config.sessionRevokedAfter[userId];
  if (typeof revokedAfter !== "number" || revokedAfter <= 0) {
    return false;
  }
  return sessionIssuedAtSec < revokedAfter;
}

export function mergePlanControlIntoFeatureFlags(
  existingFlags: unknown,
  patch: Partial<TenantPlanControlConfig>
): Record<string, unknown> {
  const root = asPlainObject(existingFlags);
  const prev = asPlainObject(root.planControl);
  const next: Record<string, unknown> = {
    ...prev,
    ...patch,
  };
  return {
    ...root,
    planControl: next,
  };
}

export async function appendTenantAuditLog(
  tenantId: string,
  entry: Omit<TenantAuditLogEntry, "id" | "timestamp">
): Promise<boolean> {
  try {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        planCode: true,
        seatLimit: true,
        quotaMaxDrawings: true,
        featureFlags: true,
      },
    });
    if (!tenant) return false;
    const ent = resolveEffectivePlanEntitlements(tenant);
    if (!ent.auditLogAllowed) {
      return false;
    }

    const record: TenantAuditLogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...entry,
    };

    const retentionDays = Math.max(1, ent.auditLogRetentionDays || 365);
    const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    const retained = ent.config.auditLogs.filter((e) => {
      const ts = new Date(e.timestamp).getTime();
      return Number.isNaN(ts) || ts >= cutoffMs;
    });
    const nextLogs = [record, ...retained].slice(0, 2000);
    const nextFlags = mergePlanControlIntoFeatureFlags(tenant.featureFlags, {
      auditLogs: nextLogs,
    });

    await prisma.tenant.update({
      where: { id: tenantId },
      data: { featureFlags: nextFlags as object },
    });
    return true;
  } catch (err) {
    console.warn("[plan-entitlements] appendTenantAuditLog failed:", err);
    return false;
  }
}

export function serializeClientPlanEntitlements(
  ent: EffectivePlanEntitlements
) {
  return {
    plan: ent.config.plan,
    planLabel: ent.spec.label,
    planKana: ent.spec.kana,
    editorSeats: ent.spec.fixedEditorSeats ? 1 : ent.config.editorSeats,
    fixedEditorSeats: ent.spec.fixedEditorSeats,
    viewerSeats: ent.config.viewerSeats,
    extraQuotaUnits: ent.config.extraQuotaUnits,
    perEditorFileLimit: ent.spec.perEditorFileLimit,
    tenantFileLimit: ent.tenantFileLimit,
    isUnlimitedOverride: ent.isUnlimitedOverride,
    foldersAllowed: ent.foldersAllowed,
    viewerAllowed: ent.viewerAllowed,
    adminOnlyMax: ent.adminOnlyMax,
    perUserQuotaAllowed: ent.perUserQuotaAllowed,
    perProjectQuotaAllowed: ent.perProjectQuotaAllowed,
    imageInsertAllowed: ent.imageInsertAllowed,
    defaultMemberFileLimit: ent.config.defaultMemberFileLimit,
    defaultProjectFileLimit: ent.config.defaultProjectFileLimit,
    extraQuotaAllowed: ent.extraQuotaAllowed,
    memberManageAllowed: ent.memberManageAllowed,
    forceLogoutFreezeAllowed: ent.forceLogoutFreezeAllowed,
    microsoftAuthAllowed: ent.microsoftAuthAllowed,
    modelShareAllowed: ent.modelShareAllowed,
    shareManagementAllowed: ent.shareManagementAllowed,
    auditLogAllowed: ent.auditLogAllowed,
    auditLogRetentionDays: ent.auditLogRetentionDays,
    auditLogExportAllowed: ent.auditLogExportAllowed,
    revisionNormalMaxCount: ent.revisionNormalMaxCount,
    revisionNormalRetentionDays: ent.revisionNormalRetentionDays,
    revisionProtectedMaxCount: ent.revisionProtectedMaxCount,
    sharePolicyAllowed: ent.sharePolicyAllowed,
    shareMaxExpiresDays: ent.shareMaxExpiresDays,
    bulkExportAllowed: true as const,
    singleShareAllowed: true as const,
    multiLanguageAllowed: true as const,
  };
}

export type ClientPlanEntitlements = ReturnType<
  typeof serializeClientPlanEntitlements
>;
