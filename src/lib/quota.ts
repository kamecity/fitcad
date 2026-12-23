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

export async function getPlanMaxUsersConfig(): Promise<
  Record<UnifiedPlanCode, number>
> {
  const row = await prisma.systemConfig.findUnique({
    where: { id: PLAN_MAX_USERS_CONFIG_ID },
  });
  if (!row) {
    return {
      CORP_FREE: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_FREE.maxUsers,
      CORP_MINI: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_MINI.maxUsers,
      CORP_BASIC: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_BASIC.maxUsers,
      CORP_PRO: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_PRO.maxUsers,
    };
  }
  return {
    CORP_FREE: Math.max(1, row.personalFreeMaxDrawings || 2),
    CORP_MINI: Math.max(1, row.corporateFreeMaxDrawings || 2),
    CORP_BASIC: Math.max(1, row.personalPaidMaxDrawings || 2),
    CORP_PRO: Math.max(1, row.corporatePaidMaxDrawings || 2),
  };
}

export async function upsertPlanMaxUsersConfig(
  maxUsers: Partial<Record<UnifiedPlanCode, number>>
): Promise<void> {
  const current = await getPlanMaxUsersConfig();
  const next = {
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
    CORP_PRO:
      typeof maxUsers.CORP_PRO === "number" && maxUsers.CORP_PRO > 0
        ? Math.floor(maxUsers.CORP_PRO)
        : current.CORP_PRO,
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

export function buildUnifiedPlanDefaultsFromConfigs(
  sysConfig: SystemConfig,
  maxUsersMap: Record<UnifiedPlanCode, number>
): Record<UnifiedPlanCode, UnifiedPlanQuotaDefault> {
  return {
    CORP_FREE: {
      maxDrawings: sysConfig.personalFreeMaxDrawings,
      maxDbMb: Math.max(1, Math.round(Number(sysConfig.personalFreeMaxDbBytes) / MB_BYTES)),
      maxUsers: maxUsersMap.CORP_FREE,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_FREE.clashCheckMonthlyLimit,
    },
    CORP_MINI: {
      maxDrawings: sysConfig.corporateFreeMaxDrawings,
      maxDbMb: Math.max(1, Math.round(Number(sysConfig.corporateFreeMaxDbBytes) / MB_BYTES)),
      maxUsers: maxUsersMap.CORP_MINI,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_MINI.clashCheckMonthlyLimit,
    },
    CORP_BASIC: {
      maxDrawings: sysConfig.personalPaidMaxDrawings,
      maxDbMb: Math.max(1, Math.round(Number(sysConfig.personalPaidMaxDbBytes) / MB_BYTES)),
      maxUsers: maxUsersMap.CORP_BASIC,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_BASIC.clashCheckMonthlyLimit,
    },
    CORP_PRO: {
      maxDrawings: sysConfig.corporatePaidMaxDrawings,
      maxDbMb: Math.max(1, Math.round(Number(sysConfig.corporatePaidMaxDbBytes) / MB_BYTES)),
      maxUsers: maxUsersMap.CORP_PRO,
      clashCheckMonthlyLimit: DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_PRO.clashCheckMonthlyLimit,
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
      case "CORP_PRO":
        return {
          maxDrawings: config.corporatePaidMaxDrawings,
          maxDbBytes: config.corporatePaidMaxDbBytes,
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
  // Usage
  tenantUsedDrawings: number;
  tenantUsedDbBytes: number;
  userUsedDrawings: number;
  userUsedDbBytes: number;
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

export async function computeEffectiveQuota(
  tenant: Tenant,
  user: User
): Promise<EffectiveQuotaSummary> {
  const sysConfig = await getOrCreateSystemConfig();
  const layer1 = resolveLayer1PlanDefaults(sysConfig, tenant.planType, tenant.planCode);
  const storageBytesFromMb =
    tenant.storageLimitMb > 0
      ? tenant.storageLimitMb * MB_BYTES
      : Number(layer1.maxDbBytes);

  const tenantMaxDrawings = tenant.quotaMaxDrawings ?? layer1.maxDrawings;
  const tenantMaxDbBytes = Number(
    tenant.quotaMaxDbBytes ?? BigInt(storageBytesFromMb)
  );

  const userAllocDrawings = user.allocatedMaxDrawings;
  const userAllocBytes =
    user.allocatedMaxDbBytes !== null ? Number(user.allocatedMaxDbBytes) : null;

  const userEffectiveMaxDrawings =
    userAllocDrawings !== null
      ? Math.min(tenantMaxDrawings, userAllocDrawings)
      : tenantMaxDrawings;
  const userEffectiveMaxDbBytes =
    userAllocBytes !== null
      ? Math.min(tenantMaxDbBytes, userAllocBytes)
      : tenantMaxDbBytes;

  const activeMembershipCount = await prisma.membership.count({
    where: {
      tenantId: tenant.id,
      status: "ACTIVE",
      user: { isActive: true, isSuspended: false },
    },
  });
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

  const currentMonth = getCurrentJstMonthKey();
  const clashUsed =
    tenant.clashCheckUsedMonth === currentMonth
      ? tenant.clashCheckUsedCount
      : 0;
  const maxSeats = Math.max(1, tenant.seatLimit || tenant.maxBillableSeats || 1);

  return {
    systemMaxDrawings: layer1.maxDrawings,
    systemMaxDbBytes: Number(layer1.maxDbBytes),
    tenantMaxDrawings,
    tenantMaxDbBytes,
    tenantHasCustomOverride:
      tenant.quotaMaxDrawings !== null || tenant.quotaMaxDbBytes !== null,
    userEffectiveMaxDrawings,
    userEffectiveMaxDbBytes,
    userAllocatedMaxDrawings: userAllocDrawings,
    userAllocatedMaxDbBytes: userAllocBytes,
    tenantUsedDrawings: tenant.usedDrawingCount,
    tenantUsedDbBytes: Number(tenant.usedDbBytes),
    userUsedDrawings: user.usedDrawingCount,
    userUsedDbBytes: Number(user.usedDbBytes),
    billableSeatCount,
    maxBillableSeats: maxSeats,
    storageLimitMb: Math.round(tenantMaxDbBytes / MB_BYTES),
    modelLimit: tenant.modelLimit || 10,
    clashCheckMonthlyLimit: tenant.clashCheckMonthlyLimit,
    clashCheckUsedCount: clashUsed,
    clashCheckMonth: currentMonth,
  };
}

export async function recalculateTenantAndUserUsage(
  tenantId: string,
  userId?: string
): Promise<void> {
  const tenantAgg = await prisma.drawing.aggregate({
    where: { tenantId, deletedAt: null },
    _count: { _all: true },
    _sum: { dataSizeBytes: true },
  });

  const revAgg = await prisma.drawingRevision.aggregate({
    where: {
      drawing: { tenantId, deletedAt: null },
    },
    _sum: { dataSizeBytes: true },
  });

  // Count synced shared drawings (同期) toward recipient tenant storage & count quota
  const tenantSyncedAgg = await prisma.drawingCollaborator.aggregate({
    where: {
      isSynced: true,
      user: { tenantId },
    },
    _count: { _all: true },
    _sum: { syncedDataSizeBytes: true },
  });

  const totalTenantBytes =
    BigInt(tenantAgg._sum.dataSizeBytes ?? 0) +
    BigInt(revAgg._sum.dataSizeBytes ?? 0) +
    BigInt(tenantSyncedAgg._sum.syncedDataSizeBytes ?? 0);

  await prisma.tenant.update({
    where: { id: tenantId },
    data: {
      usedDrawingCount: tenantAgg._count._all + tenantSyncedAgg._count._all,
      usedDbBytes: totalTenantBytes,
    },
  });

  if (userId) {
    const userAgg = await prisma.drawing.aggregate({
      where: { tenantId, createdByUserId: userId, deletedAt: null },
      _count: { _all: true },
      _sum: { dataSizeBytes: true },
    });
    const userRevAgg = await prisma.drawingRevision.aggregate({
      where: {
        createdById: userId,
        drawing: { tenantId, deletedAt: null },
      },
      _sum: { dataSizeBytes: true },
    });
    const userSyncedAgg = await prisma.drawingCollaborator.aggregate({
      where: {
        isSynced: true,
        userId,
      },
      _count: { _all: true },
      _sum: { syncedDataSizeBytes: true },
    });
    await prisma.user.update({
      where: { id: userId },
      data: {
        usedDrawingCount: userAgg._count._all + userSyncedAgg._count._all,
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
