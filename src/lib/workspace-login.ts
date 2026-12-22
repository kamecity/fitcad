import type { MembershipRole, TenantRole, TenantType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { mapMembershipRoleToTenantRole } from "@/lib/plans";
import { generateUniqueTenantCode } from "@/lib/quota";

export interface LoginWorkspaceChoice {
  membershipId: string;
  tenantId: string;
  tenantName: string;
  tenantNumber: string;
  tenantCode: string;
  tenantType: TenantType;
  planCode: string;
  role: MembershipRole;
  commentTitle: string;
}

/**
 * 法人所属ユーザーであっても個人ワークスペース（PERSONAL_FREE: 10図面 / 10MB）を常に保持・有効状態に保つ。
 * まだ個人テナントを持たない既存法人シードユーザー等の場合は自動作成して OWNER Membership を紐付ける。
 */
export async function ensurePersonalWorkspaceForUser(user: {
  id: string;
  displayName: string;
  preferredLanguage?: string | null;
}): Promise<void> {
  const existingPersonalMbr = await prisma.membership.findFirst({
    where: {
      userId: user.id,
      tenant: { tenantType: "PERSONAL" },
    },
    include: { tenant: true },
  });

  if (existingPersonalMbr) {
    if (existingPersonalMbr.status !== "ACTIVE") {
      await prisma.membership.update({
        where: { id: existingPersonalMbr.id },
        data: { status: "ACTIVE", role: "OWNER" },
      });
    }
    if (!existingPersonalMbr.tenant.isActive) {
      await prisma.tenant.update({
        where: { id: existingPersonalMbr.tenantId },
        data: { isActive: true },
      });
    }
    return;
  }

  const { appCode, tenantNumber, tenantCode } = await generateUniqueTenantCode();
  await prisma.$transaction(async (tx) => {
    const personalTenant = await tx.tenant.create({
      data: {
        appCode,
        tenantNumber,
        tenantCode,
        name: `${user.displayName || "個人"} ワークスペース`,
        tenantType: "PERSONAL",
        planType: "PERSONAL_FREE",
        planCode: "PERSONAL_FREE",
        isAdHidden: false,
        seatLimit: 1,
        maxBillableSeats: 1,
        storageLimitMb: 10,
        modelLimit: 3,
        clashCheckMonthlyLimit: 5,
        defaultLanguage: user.preferredLanguage || "ja",
      },
    });

    await tx.membership.create({
      data: {
        userId: user.id,
        tenantId: personalTenant.id,
        role: "OWNER",
        status: "ACTIVE",
      },
    });

    await tx.project.create({
      data: {
        tenantId: personalTenant.id,
        name: "作業用",
        isDefaultWork: true,
        sortOrder: -100,
      },
    });
  });
}

/**
 * ログイン直後の遷移先テナントおよびワークスペース選択UI表示要否を判定する
 * 1. inviteToken 参加直後 -> 参加した法人ワークスペースを直接開く
 * 2. /login?tenant=[6桁番号]（または8桁コード）指定あり -> 指定された法人ワークスペースを直接開く
 * 3. 通常の /login:
 *    - 個人枠のみ -> 個人ワークスペースへ直接遷移
 *    - 法人テナントに1つ以上所属 -> requiresWorkspaceSelection: true で個人枠＋所属法人枠の選択UIを表示
 */
export async function resolvePostLoginWorkspaceRouting(params: {
  userId: string;
  requestedTenantParam?: string | null;
  acceptedInviteTenantId?: string | null;
}): Promise<
  | {
      ok: true;
      targetTenantId: string;
      targetTenantCode: string;
      targetTenantRole: TenantRole;
      requiresWorkspaceSelection: boolean;
      workspaces: LoginWorkspaceChoice[];
    }
  | {
      ok: false;
      error: string;
      status: number;
    }
> {
  const memberships = await prisma.membership.findMany({
    where: {
      userId: params.userId,
      status: "ACTIVE",
      tenant: { isActive: true },
    },
    include: {
      tenant: {
        select: {
          id: true,
          name: true,
          tenantNumber: true,
          tenantCode: true,
          tenantType: true,
          planCode: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  // Sort PERSONAL workspace(s) first, followed by CORPORATE workspaces
  const sorted = [...memberships].sort((a, b) => {
    if (a.tenant.tenantType !== b.tenant.tenantType) {
      return a.tenant.tenantType === "PERSONAL" ? -1 : 1;
    }
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  const choices: LoginWorkspaceChoice[] = sorted.map((m) => ({
    membershipId: m.id,
    tenantId: m.tenant.id,
    tenantName: m.tenant.name,
    tenantNumber: m.tenant.tenantNumber,
    tenantCode: m.tenant.tenantCode,
    tenantType: m.tenant.tenantType,
    planCode: m.tenant.planCode,
    role: m.role,
    commentTitle: m.commentTitle || "",
  }));

  if (choices.length === 0) {
    return {
      ok: false,
      error: "有効なワークスペースが見つかりません。",
      status: 403,
    };
  }

  // 1. Invite link acceptance -> directly open invited workspace
  if (params.acceptedInviteTenantId) {
    const invited = sorted.find(
      (m) => m.tenant.id === params.acceptedInviteTenantId
    );
    if (invited) {
      return {
        ok: true,
        targetTenantId: invited.tenant.id,
        targetTenantCode: invited.tenant.tenantCode,
        targetTenantRole: mapMembershipRoleToTenantRole(invited.role),
        requiresWorkspaceSelection: false,
        workspaces: choices,
      };
    }
  }

  // 2. Explicit `/login?tenant=[6桁番号]` (or 8-digit tenantCode)
  const cleanParam = (params.requestedTenantParam || "").trim();
  if (cleanParam) {
    const matched = sorted.find(
      (m) =>
        m.tenant.tenantNumber === cleanParam ||
        m.tenant.tenantCode === cleanParam
    );
    if (!matched) {
      return {
        ok: false,
        error: `指定されたテナント番号（${cleanParam}）への有効な所属権限がありません。`,
        status: 403,
      };
    }
    return {
      ok: true,
      targetTenantId: matched.tenant.id,
      targetTenantCode: matched.tenant.tenantCode,
      targetTenantRole: mapMembershipRoleToTenantRole(matched.role),
      requiresWorkspaceSelection: false,
      workspaces: choices,
    };
  }

  // 3. Normal `/login`
  const personalChoice = sorted.find((m) => m.tenant.tenantType === "PERSONAL") || sorted[0];
  const corporateCount = sorted.filter(
    (m) => m.tenant.tenantType === "CORPORATE"
  ).length;

  return {
    ok: true,
    targetTenantId: personalChoice.tenant.id,
    targetTenantCode: personalChoice.tenant.tenantCode,
    targetTenantRole: mapMembershipRoleToTenantRole(personalChoice.role),
    requiresWorkspaceSelection: corporateCount >= 1,
    workspaces: choices,
  };
}
