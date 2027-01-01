import type {
  PlanCode,
  PlanType,
  SystemConfig,
  Tenant,
  TenantRole,
  User,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentJstMonthKey, getPlanDefinition } from "@/lib/plans";
import {
  resolveEffectivePlanEntitlements,
  resolveProjectAllocatedFileLimit,
  resolveUserAllocatedFileLimit,
} from "@/lib/plan-entitlements";
import {
  DEFAULT_UNIFIED_PLAN_QUOTAS,
  normalizeSysadminPlanCode,
  type UnifiedPlanCode,
  type UnifiedPlanQuotaDefault,
} from "@/lib/sysadmin-plans";

export const MB_BYTES = 1024 * 1024;

export function hasCadLicenseRole(role: TenantRole): boolean {
  return role === "ADMIN_AND_USER" || role === "CAD_USER";
}

export function hasTenantAdminRole(role: TenantRole): boolean {
  return role === "ADMIN_AND_USER" || role === "ADMIN_ONLY";
}

export function planAllowsDesktopExe(
  plan: PlanType,
  planCode?: PlanCode | string | null
): boolean {
  if (
    planCode === "PERSONAL_PRO" ||
    planCode === "PERSONAL_MAX" ||
    planCode === "CORP_STANDARD"
  ) {
    return true;
  }
  return plan === "PERSONAL_PAID" || plan === "CORPORATE_PAID";
}

export function planShowsAds(
  plan: PlanType,
  tenantOpts?: { isAdHidden?: boolean; planCode?: PlanCode | string | null }
): boolean {
  if (tenantOpts?.isAdHidden) return false;
  if (tenantOpts?.planCode) {
    return !getPlanDefinition(tenantOpts.planCode).isAdHidden;
  }
  return plan === "PERSONAL_FREE" || plan === "CORPORATE_FREE";
}

export async function getOrCreateSystemConfig(): Promise<SystemConfig> {
  const existing = await prisma.systemConfig.findUnique({
    where: { id: "default" },
  });
  if (existing) return existing;
  return prisma.systemConfig.create({
    data: {
      id: "default",
      appCode: (process.env.FITCAD_APP_CODE || "24").slice(0, 2).padStart(2, "0"),
      personalFreeMaxDrawings: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_FREE.maxDrawings,
      personalFreeMaxDbBytes: BigInt(
        DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_FREE.maxDbMb * MB_BYTES
      ),
      corporateFreeMaxDrawings: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_MINI.maxDrawings,
      corporateFreeMaxDbBytes: BigInt(
        DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_MINI.maxDbMb * MB_BYTES
      ),
      personalPaidMaxDrawings: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_BASIC.maxDrawings,
      personalPaidMaxDbBytes: BigInt(
        DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_BASIC.maxDbMb * MB_BYTES
      ),
      corporatePaidMaxDrawings: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_PRO.maxDrawings,
      corporatePaidMaxDbBytes: BigInt(
        DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_PRO.maxDbMb * MB_BYTES
      ),
      defaultLanguage: "ja",
    },
  });
}

export const PLAN_MAX_USERS_CONFIG_ID = "plan_max_users";
export const PLAN_DEFAULTS_V2_CONFIG_ID = "plan_defaults_v2";

export async function getPlanMaxUsersConfig(): Promise<
  Record<UnifiedPlanCode, number>
> {
  const [row, v2Row] = await Promise.all([
    prisma.systemConfig.findUnique({ where: { id: PLAN_MAX_USERS_CONFIG_ID } }),
    prisma.systemConfig.findUnique({
      where: { id: PLAN_DEFAULTS_V2_CONFIG_ID },
      select: { legalNoticeJson: true },
    }),
  ]);
  const v2 =
    v2Row?.legalNoticeJson &&
    typeof v2Row.legalNoticeJson === "object" &&
    !Array.isArray(v2Row.legalNoticeJson)
      ? (v2Row.legalNoticeJson as Record<string, { maxUsers?: number }>)
      : {};
  return {
    CORP_FREE: Math.max(
      1,
      v2.CORP_FREE?.maxUsers || row?.personalFreeMaxDrawings || DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_FREE.maxUsers
    ),
    CORP_MINI: Math.max(
      1,
      v2.CORP_MINI?.maxUsers || row?.corporateFreeMaxDrawings || DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_MINI.maxUsers
    ),
    CORP_BASIC: Math.max(
      1,
      v2.CORP_BASIC?.maxUsers || row?.personalPaidMaxDrawings || DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_BASIC.maxUsers
    ),
    CORP_STANDARD: Math.max(
      1,
      v2.CORP_STANDARD?.maxUsers || DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_STANDARD.maxUsers
    ),
    CORP_PRO: Math.max(
      1,
      v2.CORP_PRO?.maxUsers || row?.corporatePaidMaxDrawings || DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_PRO.maxUsers
    ),
    PERSONAL_MAX: Math.max(
      1,
      v2.PERSONAL_MAX?.maxUsers || DEFAULT_UNIFIED_PLAN_QUOTAS.PERSONAL_MAX.maxUsers
    ),
  };
}

export async function upsertPlanMaxUsersConfig(
  maxUsers: Partial<Record<UnifiedPlanCode, number>>
): Promise<void> {
  const current = await getPlanMaxUsersConfig();
  const next: Record<UnifiedPlanCode, number> = {
    CORP_FREE:
      typeof maxUsers.CORP_FREE === "number" && maxUsers.CORP_FREE > 0
        ? Math.floor(maxUsers.CORP_FREE)
        : current.CORP_FREE,
    CORP_MINI:
      typeof maxUsers.CORP_MINI === "number" && maxUsers.CORP_MINI > 0
        ? Math.floor(maxUsers.CORP_MINI)
        : current.CORP_MINI,
    CORP_BASIC:
      typeof maxUsers.CORP_BASIC === "number" && maxUsers.CORP_BASIC > 0
        ? Math.floor(maxUsers.CORP_BASIC)
        : current.CORP_BASIC,
    CORP_STANDARD:
      typeof maxUsers.CORP_STANDARD === "number" && maxUsers.CORP_STANDARD > 0
        ? Math.floor(maxUsers.CORP_STANDARD)
        : current.CORP_STANDARD,
    CORP_PRO:
      typeof maxUsers.CORP_PRO === "number" && maxUsers.CORP_PRO > 0
        ? Math.floor(maxUsers.CORP_PRO)
        : current.CORP_PRO,
    PERSONAL_MAX:
      typeof maxUsers.PERSONAL_MAX === "number" && maxUsers.PERSONAL_MAX > 0
        ? Math.floor(maxUsers.PERSONAL_MAX)
        : current.PERSONAL_MAX,
  };
  await prisma.systemConfig.upsert({
    where: { id: PLAN_MAX_USERS_CONFIG_ID },
    create: {
      id: PLAN_MAX_USERS_CONFIG_ID,
      appCode: (process.env.FITCAD_APP_CODE || "24").slice(0, 2).padStart(2, "0"),
      personalFreeMaxDrawings: next.CORP_FREE,
      corporateFreeMaxDrawings: next.CORP_MINI,
      personalPaidMaxDrawings: next.CORP_BASIC,
      corporatePaidMaxDrawings: next.CORP_PRO,
      defaultLanguage: "ja",
    },
    update: {
      personalFreeMaxDrawings: next.CORP_FREE,
      corporateFreeMaxDrawings: next.CORP_MINI,
      personalPaidMaxDrawings: next.CORP_BASIC,
      corporatePaidMaxDrawings: next.CORP_PRO,
    },
  });
}

export async function upsertPlanDefaultsV2Config(
  defaults: Partial<Record<UnifiedPlanCode, { maxDrawings?: number; maxDbMb?: number; maxUsers?: number }>>
): Promise<void> {
  const existing = await prisma.systemConfig.findUnique({
    where: { id: PLAN_DEFAULTS_V2_CONFIG_ID },
    select: { legalNoticeJson: true },
  });
  const prev =
    existing?.legalNoticeJson &&
    typeof existing.legalNoticeJson === "object" &&
    !Array.isArray(existing.legalNoticeJson)
      ? (existing.legalNoticeJson as Record<string, Partial<UnifiedPlanQuotaDefault>>)
      : {};
  const next: Record<string, Partial<UnifiedPlanQuotaDefault>> = { ...prev };
  for (const [k, v] of Object.entries(defaults)) {
    if (!v) continue;
    next[k] = {
      ...(prev[k] || {}),
      ...(typeof v.maxDrawings === "number" && v.maxDrawings > 0
        ? { maxDrawings: Math.floor(v.maxDrawings) }
        : {}),
      ...(typeof v.maxDbMb === "number" && v.maxDbMb > 0
        ? { maxDbMb: Math.floor(v.maxDbMb) }
        : {}),
      ...(typeof v.maxUsers === "number" && v.maxUsers > 0
        ? { maxUsers: Math.floor(v.maxUsers) }
        : {}),
    };
  }
  await prisma.systemConfig.upsert({
    where: { id: PLAN_DEFAULTS_V2_CONFIG_ID },
    create: {
      id: PLAN_DEFAULTS_V2_CONFIG_ID,
      appCode: (process.env.FITCAD_APP_CODE || "24").slice(0, 2).padStart(2, "0"),
      defaultLanguage: "ja",
      legalNoticeJson: next as object,
    },
    update: {
      legalNoticeJson: next as object,
    },
  });
}

export function buildUnifiedPlanDefaultsFromConfigs(
  sysConfig: SystemConfig,
  maxUsersMap: Record<UnifiedPlanCode, number>,
  v2Overrides?: Record<string, Partial<UnifiedPlanQuotaDefault>>
): Record<UnifiedPlanCode, UnifiedPlanQuotaDefault> {
  const v2 = v2Overrides || {};
  return {
    CORP_FREE: {
      maxDrawings: v2.CORP_FREE?.maxDrawings ?? sysConfig.personalFreeMaxDrawings,
      maxDbMb:
        v2.CORP_FREE?.maxDbMb ??
        Math.max(1, Math.round(Number(sysConfig.personalFreeMaxDbBytes) / MB_BYTES)),
      maxUsers: maxUsersMap.CORP_FREE,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_FREE.clashCheckMonthlyLimit,
    },
    CORP_MINI: {
      maxDrawings: v2.CORP_MINI?.maxDrawings ?? sysConfig.corporateFreeMaxDrawings,
      maxDbMb:
        v2.CORP_MINI?.maxDbMb ??
        Math.max(1, Math.round(Number(sysConfig.corporateFreeMaxDbBytes) / MB_BYTES)),
      maxUsers: maxUsersMap.CORP_MINI,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_MINI.clashCheckMonthlyLimit,
    },
    CORP_BASIC: {
      maxDrawings: v2.CORP_BASIC?.maxDrawings ?? sysConfig.personalPaidMaxDrawings,
      maxDbMb:
        v2.CORP_BASIC?.maxDbMb ??
        Math.max(1, Math.round(Number(sysConfig.personalPaidMaxDbBytes) / MB_BYTES)),
      maxUsers: maxUsersMap.CORP_BASIC,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_BASIC.clashCheckMonthlyLimit,
    },
    CORP_STANDARD: {
      maxDrawings:
        v2.CORP_STANDARD?.maxDrawings ??
        DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_STANDARD.maxDrawings,
      maxDbMb:
        v2.CORP_STANDARD?.maxDbMb ??
        DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_STANDARD.maxDbMb,
      maxUsers: maxUsersMap.CORP_STANDARD,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_STANDARD.clashCheckMonthlyLimit,
    },
    CORP_PRO: {
      maxDrawings: v2.CORP_PRO?.maxDrawings ?? sysConfig.corporatePaidMaxDrawings,
      maxDbMb:
        v2.CORP_PRO?.maxDbMb ??
        Math.max(1, Math.round(Number(sysConfig.corporatePaidMaxDbBytes) / MB_BYTES)),
      maxUsers: maxUsersMap.CORP_PRO,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_PRO.clashCheckMonthlyLimit,
    },
    PERSONAL_MAX: {
      maxDrawings:
        v2.PERSONAL_MAX?.maxDrawings ??
        DEFAULT_UNIFIED_PLAN_QUOTAS.PERSONAL_MAX.maxDrawings,
      maxDbMb:
        v2.PERSONAL_MAX?.maxDbMb ??
        DEFAULT_UNIFIED_PLAN_QUOTAS.PERSONAL_MAX.maxDbMb,
      maxUsers: maxUsersMap.PERSONAL_MAX,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.PERSONAL_MAX.clashCheckMonthlyLimit,
    },
  };
}

export function buildQuotaExceededMessage(
  kind: "drawings" | "storage",
  limitLabel?: string,
  options?: { hasCorporateWorkspace?: boolean }
): string {
  const target =
    kind === "drawings"
      ? `図面登録数の上限${limitLabel ? `（${limitLabel}）` : ""}`
      : `保管容量の上限${limitLabel ? `（${limitLabel}）` : ""}`;
  if (options?.hasCorporateWorkspace) {
    return `${target}に達しています。不要な図面を削除するか、所属している法人ワークスペースへ切り替えてご利用ください。`;
  }
  return `${target}に達しています。不要な図面を削除して空き枠を確保してください。`;
}

export function resolveLayer1PlanDefaults(
  config: SystemConfig,
  planType: PlanType,
  planCode?: PlanCode | string | null
): { maxDrawings: number; maxDbBytes: bigint } {
  if (planCode) {
    const unified = normalizeSysadminPlanCode(planCode);
    switch (unified) {
      case "CORP_FREE":
        return {
          maxDrawings: config.personalFreeMaxDrawings,
          maxDbBytes: config.personalFreeMaxDbBytes,
        };
      case "CORP_MINI":
        return {
          maxDrawings: config.corporateFreeMaxDrawings,
          maxDbBytes: config.corporateFreeMaxDbBytes,
        };
      case "CORP_BASIC":
        return {
          maxDrawings: config.personalPaidMaxDrawings,
          maxDbBytes: config.personalPaidMaxDbBytes,
        };
      case "CORP_STANDARD":
        return {
          maxDrawings: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_STANDARD.maxDrawings,
          maxDbBytes: BigInt(DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_STANDARD.maxDbMb * MB_BYTES),
        };
      case "CORP_PRO":
        return {
          maxDrawings: config.corporatePaidMaxDrawings,
          maxDbBytes: config.corporatePaidMaxDbBytes,
        };
      case "PERSONAL_MAX":
        return {
          maxDrawings: DEFAULT_UNIFIED_PLAN_QUOTAS.PERSONAL_MAX.maxDrawings,
          maxDbBytes: BigInt(DEFAULT_UNIFIED_PLAN_QUOTAS.PERSONAL_MAX.maxDbMb * MB_BYTES),
        };
    }
  }
  switch (planType) {
    case "PERSONAL_FREE":
      return {
        maxDrawings: config.personalFreeMaxDrawings,
        maxDbBytes: config.personalFreeMaxDbBytes,
      };
    case "PERSONAL_PAID":
      return {
        maxDrawings: config.personalPaidMaxDrawings,
        maxDbBytes: config.personalPaidMaxDbBytes,
      };
    case "CORPORATE_FREE":
      return {
        maxDrawings: config.corporateFreeMaxDrawings,
        maxDbBytes: config.corporateFreeMaxDbBytes,
      };
    case "CORPORATE_PAID":
      return {
        maxDrawings: config.corporatePaidMaxDrawings,
        maxDbBytes: config.corporatePaidMaxDbBytes,
      };
  }
}

export interface EffectiveQuotaSummary {
  // Layer 1 (System default for plan)
  systemMaxDrawings: number;
  systemMaxDbBytes: number;
  // Layer 2 (Tenant effective limit after Sysadmin override)
  tenantMaxDrawings: number;
  tenantMaxDbBytes: number;
  tenantHasCustomOverride: boolean;
  // Layer 3 (User effective limit after Tenant Admin per-user allocation)
  userEffectiveMaxDrawings: number;
  userEffectiveMaxDbBytes: number;
  userAllocatedMaxDrawings: number | null;
  userAllocatedMaxDbBytes: number | null;
  // Usage (combined 2D drawings + 3D models, 1 item = 1 count)
  tenantUsedDrawings: number;
  tenantUsedDrawings2d: number;
  tenantUsedModels3d: number;
  tenantUsedFiles: number;
  tenantMaxFiles: number | null; // null = 無制限オーバーライド
  tenantUsedDbBytes: number;
  userUsedDrawings: number;
  userUsedDrawings2d: number;
  userUsedModels3d: number;
  userUsedFiles: number;
  userAllocatedMaxFiles: number | null;
  userEffectiveMaxFiles: number | null;
  userUsedDbBytes: number;
  isUnlimitedOverride: boolean;
  // Billable seat count
  billableSeatCount: number;
  maxBillableSeats: number;
  // SaaS Plan & Clash limits
  storageLimitMb: number;
  modelLimit: number;
  clashCheckMonthlyLimit: number | null;
  clashCheckUsedCount: number;
  clashCheckMonth: string;
}

export interface ProjectFileLimitCheckContext {
  projectId?: string | null;
  projectName?: string | null;
  projectUsedFiles?: number;
  projectMaxFiles?: number | null;
}

export function evaluateFileCreationQuota(
  quota: EffectiveQuotaSummary,
  addCount = 1,
  projectLimitCtx?: ProjectFileLimitCheckContext
):
  | { allowed: true }
  | {
      allowed: false;
      reason: "tenant_limit" | "user_limit" | "project_limit";
      message: string;
    } {
  if (quota.isUnlimitedOverride) {
    return { allowed: true };
  }
  const inc = Math.max(1, Math.floor(addCount));
  if (
    quota.tenantMaxFiles !== null &&
    quota.tenantUsedFiles + inc > quota.tenantMaxFiles
  ) {
    return {
      allowed: false,
      reason: "tenant_limit",
      message: `ワークスペース全体のファイル上限（${quota.tenantMaxFiles.toLocaleString()}件、2D図面と3Dモデル合算）に達しています。不要なファイルを削除するか、プラン上限の見直しを行ってください。`,
    };
  }
  if (
    quota.userAllocatedMaxFiles !== null &&
    quota.userUsedFiles + inc > quota.userAllocatedMaxFiles
  ) {
    return {
      allowed: false,
      reason: "user_limit",
      message: `作成者の個人別ファイル上限（${quota.userAllocatedMaxFiles.toLocaleString()}件、全プロジェクトの2D図面と3Dモデル合算）に達しています。不要なファイルを削除するか、管理者に上限設定の変更を依頼してください。`,
    };
  }
  if (
    projectLimitCtx &&
    typeof projectLimitCtx.projectMaxFiles === "number" &&
    projectLimitCtx.projectMaxFiles > 0 &&
    typeof projectLimitCtx.projectUsedFiles === "number" &&
    projectLimitCtx.projectUsedFiles + inc > projectLimitCtx.projectMaxFiles
  ) {
    const pName = projectLimitCtx.projectName?.trim()
      ? `「${projectLimitCtx.projectName.trim()}」`
      : "このプロジェクト";
    return {
      allowed: false,
      reason: "project_limit",
      message: `${pName}のプロジェクト別ファイル上限（${projectLimitCtx.projectMaxFiles.toLocaleString()}件、2D図面と3Dモデル合算）に達しています。不要なファイルを削除するか、管理者に上限設定の変更を依頼してください。`,
    };
  }
  return { allowed: true };
}

export async function computeProjectFileUsage(
  tenantId: string,
  projectId: string
): Promise<number> {
  const [drawingsCount, modelsCount] = await Promise.all([
    prisma.drawing.count({
      where: { tenantId, projectId, deletedAt: null },
    }),
    prisma.modelSet.count({
      where: { tenantId, projectId, deletedAt: null },
    }),
  ]);
  return drawingsCount + modelsCount;
}

export async function evaluateFileCreationQuotaForProject(
  tenant: Tenant,
  user: User,
  projectId: string | null | undefined,
  addCount = 1
): Promise<
  | { allowed: true; quota: EffectiveQuotaSummary; projectUsedFiles: number; projectMaxFiles: number | null }
  | {
      allowed: false;
      reason: "tenant_limit" | "user_limit" | "project_limit";
      message: string;
      quota: EffectiveQuotaSummary;
      projectUsedFiles: number;
      projectMaxFiles: number | null;
    }
> {
  const quota = await computeEffectiveQuota(tenant, user);
  let projectUsedFiles = 0;
  let projectMaxFiles: number | null = null;
  let projectName: string | null = null;

  if (projectId) {
    projectMaxFiles = resolveProjectAllocatedFileLimit(tenant, projectId);
    if (projectMaxFiles !== null) {
      const [used, proj] = await Promise.all([
        computeProjectFileUsage(tenant.id, projectId),
        prisma.project.findFirst({
          where: { id: projectId, tenantId: tenant.id, deletedAt: null },
          select: { name: true },
        }),
      ]);
      projectUsedFiles = used;
      projectName = proj?.name ?? null;
    }
  }

  const check = evaluateFileCreationQuota(quota, addCount, {
    projectId,
    projectName,
    projectUsedFiles,
    projectMaxFiles,
  });
  if (!check.allowed) {
    return {
      ...check,
      quota,
      projectUsedFiles,
      projectMaxFiles,
    };
  }
  return {
    allowed: true,
    quota,
    projectUsedFiles,
    projectMaxFiles,
  };
}

export async function computeEffectiveQuota(
  tenant: Tenant,
  user: User
): Promise<EffectiveQuotaSummary> {
  const sysConfig = await getOrCreateSystemConfig();
  const layer1 = resolveLayer1PlanDefaults(sysConfig, tenant.planType, tenant.planCode);
  const entitlements = resolveEffectivePlanEntitlements(tenant);
  const isUnlimitedOverride = entitlements.isUnlimitedOverride;

  const storageBytesFromMb =
    tenant.storageLimitMb > 0
      ? tenant.storageLimitMb * MB_BYTES
      : Number(layer1.maxDbBytes);

  const tenantMaxFiles = entitlements.tenantFileLimit;
  const tenantMaxDrawings = tenantMaxFiles ?? 999999999;
  const tenantMaxDbBytes = isUnlimitedOverride
    ? 999999999 * MB_BYTES
    : Number(tenant.quotaMaxDbBytes ?? BigInt(storageBytesFromMb));

  const userAllocatedMaxFiles = resolveUserAllocatedFileLimit(tenant, user);
  const userEffectiveMaxFiles = isUnlimitedOverride
    ? null
    : userAllocatedMaxFiles !== null && tenantMaxFiles !== null
      ? Math.min(tenantMaxFiles, userAllocatedMaxFiles)
      : userAllocatedMaxFiles ?? tenantMaxFiles;

  const userAllocBytes =
    !isUnlimitedOverride && user.allocatedMaxDbBytes !== null
      ? Number(user.allocatedMaxDbBytes)
      : null;

  const userEffectiveMaxDrawings = userEffectiveMaxFiles ?? 999999999;
  const userEffectiveMaxDbBytes =
    userAllocBytes !== null
      ? Math.min(tenantMaxDbBytes, userAllocBytes)
      : tenantMaxDbBytes;

  const [
    activeMembershipCount,
    tenantDrawings2dCount,
    tenantSyncedCount,
    tenantModels3dCount,
    userDrawings2dCount,
    userSyncedCount,
    userModels3dCount,
  ] = await Promise.all([
    prisma.membership.count({
      where: {
        tenantId: tenant.id,
        status: "ACTIVE",
        user: { isActive: true, isSuspended: false },
      },
    }),
    prisma.drawing.count({
      where: { tenantId: tenant.id, deletedAt: null },
    }),
    prisma.drawingCollaborator.count({
      where: { isSynced: true, user: { tenantId: tenant.id } },
    }),
    prisma.modelSet.count({
      where: { tenantId: tenant.id, deletedAt: null },
    }),
    prisma.drawing.count({
      where: { tenantId: tenant.id, createdByUserId: user.id, deletedAt: null },
    }),
    prisma.drawingCollaborator.count({
      where: { isSynced: true, userId: user.id },
    }),
    prisma.modelSet.count({
      where: { tenantId: tenant.id, createdByUserId: user.id, deletedAt: null },
    }),
  ]);

  const billableSeatCount =
    activeMembershipCount > 0
      ? activeMembershipCount
      : await prisma.user.count({
          where: {
            tenantId: tenant.id,
            isActive: true,
            isSuspended: false,
            tenantRole: { in: ["ADMIN_AND_USER", "CAD_USER"] },
          },
        });

  const tenantUsedDrawings2d = tenantDrawings2dCount + tenantSyncedCount;
  const tenantUsedModels3d = tenantModels3dCount;
  const tenantUsedFiles = tenantUsedDrawings2d + tenantUsedModels3d;

  const userUsedDrawings2d = userDrawings2dCount + userSyncedCount;
  const userUsedModels3d = userModels3dCount;
  const userUsedFiles = userUsedDrawings2d + userUsedModels3d;

  const currentMonth = getCurrentJstMonthKey();
  const clashUsed =
    tenant.clashCheckUsedMonth === currentMonth
      ? tenant.clashCheckUsedCount
      : 0;
  const maxSeats = Math.max(
    1,
    entitlements.spec.fixedEditorSeats
      ? 1
      : entitlements.config.editorSeats || tenant.seatLimit || tenant.maxBillableSeats || 1
  );

  return {
    systemMaxDrawings: layer1.maxDrawings,
    systemMaxDbBytes: Number(layer1.maxDbBytes),
    tenantMaxDrawings,
    tenantMaxDbBytes,
    tenantHasCustomOverride:
      isUnlimitedOverride ||
      tenant.quotaMaxDrawings !== null ||
      tenant.quotaMaxDbBytes !== null,
    userEffectiveMaxDrawings,
    userEffectiveMaxDbBytes,
    userAllocatedMaxDrawings: userAllocatedMaxFiles,
    userAllocatedMaxDbBytes: userAllocBytes,
    tenantUsedDrawings: tenantUsedFiles,
    tenantUsedDrawings2d,
    tenantUsedModels3d,
    tenantUsedFiles,
    tenantMaxFiles,
    tenantUsedDbBytes: Number(tenant.usedDbBytes),
    userUsedDrawings: userUsedFiles,
    userUsedDrawings2d,
    userUsedModels3d,
    userUsedFiles,
    userAllocatedMaxFiles,
    userEffectiveMaxFiles,
    userUsedDbBytes: Number(user.usedDbBytes),
    isUnlimitedOverride,
    billableSeatCount,
    maxBillableSeats: maxSeats,
    storageLimitMb: isUnlimitedOverride
      ? 999999
      : Math.round(tenantMaxDbBytes / MB_BYTES),
    modelLimit: tenant.modelLimit || 10,
    clashCheckMonthlyLimit: isUnlimitedOverride
      ? null
      : tenant.clashCheckMonthlyLimit,
    clashCheckUsedCount: clashUsed,
    clashCheckMonth: currentMonth,
  };
}

export async function recalculateTenantAndUserUsage(
  tenantId: string,
  userId?: string
): Promise<void> {
  const [tenantAgg, revAgg, tenantSyncedAgg, tenantModelCount] =
    await Promise.all([
      prisma.drawing.aggregate({
        where: { tenantId, deletedAt: null },
        _count: { _all: true },
        _sum: { dataSizeBytes: true },
      }),
      prisma.drawingRevision.aggregate({
        where: {
          drawing: { tenantId, deletedAt: null },
        },
        _sum: { dataSizeBytes: true },
      }),
      prisma.drawingCollaborator.aggregate({
        where: {
          isSynced: true,
          user: { tenantId },
        },
        _count: { _all: true },
        _sum: { syncedDataSizeBytes: true },
      }),
      prisma.modelSet.count({
        where: { tenantId, deletedAt: null },
      }),
    ]);

  const totalTenantBytes =
    BigInt(tenantAgg._sum.dataSizeBytes ?? 0) +
    BigInt(revAgg._sum.dataSizeBytes ?? 0) +
    BigInt(tenantSyncedAgg._sum.syncedDataSizeBytes ?? 0);

  await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      usedDrawingCount:
        tenantAgg._count._all + tenantSyncedAgg._count._all + tenantModelCount,
      usedDbBytes: totalTenantBytes,
    },
  });

  if (userId) {
    const [userAgg, userRevAgg, userSyncedAgg, userModelCount] =
      await Promise.all([
        prisma.drawing.aggregate({
          where: { tenantId, createdByUserId: userId, deletedAt: null },
          _count: { _all: true },
          _sum: { dataSizeBytes: true },
        }),
        prisma.drawingRevision.aggregate({
          where: {
            createdById: userId,
            drawing: { tenantId, deletedAt: null },
          },
          _sum: { dataSizeBytes: true },
        }),
        prisma.drawingCollaborator.aggregate({
          where: {
            isSynced: true,
            userId,
          },
          _count: { _all: true },
          _sum: { syncedDataSizeBytes: true },
        }),
        prisma.modelSet.count({
          where: { tenantId, createdByUserId: userId, deletedAt: null },
        }),
      ]);
    await prisma.user.update({
      where: { id: userId },
      data: {
        usedDrawingCount:
          userAgg._count._all + userSyncedAgg._count._all + userModelCount,
        usedDbBytes:
          BigInt(userAgg._sum.dataSizeBytes ?? 0) +
          BigInt(userRevAgg._sum.dataSizeBytes ?? 0) +
          BigInt(userSyncedAgg._sum.syncedDataSizeBytes ?? 0),
      },
    });
  }
}

export async function generateUniqueTenantCode(appCodeInput?: string): Promise<{
  appCode: string;
  tenantNumber: string;
  tenantCode: string;
}> {
  const sysConfig = await getOrCreateSystemConfig();
  const appCode = (appCodeInput || sysConfig.appCode || "24")
    .replace(/\D/g, "")
    .slice(0, 2)
    .padStart(2, "0");

  for (let attempt = 0; attempt < 30; attempt++) {
    const num = Math.floor(100000 + Math.random() * 900000).toString();
    const tenantCode = `${appCode}${num}`;
    const exists = await prisma.tenant.findUnique({
      where: { tenantCode },
      select: { id: true },
    });
    if (!exists) {
      return { appCode, tenantNumber: num, tenantCode };
    }
  }
  throw new Error("Failed to allocate unique 8-digit tenant code");
}
