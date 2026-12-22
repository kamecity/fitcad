import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { createDefaultCadDocument } from "../src/lib/cad/types";

const prisma = new PrismaClient();
const MB_BYTES = 1024 * 1024;

function jsonByteSize(data: unknown): number {
  return Buffer.byteLength(JSON.stringify(data), "utf8");
}

function sha256Hex(data: unknown): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(data))
    .digest("hex");
}

async function ensureWorkProjectForSeed(tenantId: string) {
  let work = await prisma.project.findFirst({
    where: { tenantId, isDefaultWork: true, deletedAt: null },
  });
  if (!work) {
    work = await prisma.project.create({
      data: {
        tenantId,
        name: "作業用",
        isDefaultWork: true,
        sortOrder: -100,
      },
    });
  } else if (work.name !== "作業用") {
    work = await prisma.project.update({
      where: { id: work.id },
      data: { name: "作業用" },
    });
  }
  await prisma.folder.updateMany({
    where: { tenantId, projectId: null, deletedAt: null },
    data: { projectId: work.id },
  });
  await prisma.drawing.updateMany({
    where: { tenantId, projectId: null, deletedAt: null },
    data: { projectId: work.id },
  });
  return work;
}

async function main() {
  console.log("[seed] Initializing FitCAD database seed...");

  // 1. SystemConfig (Layer 1 default quotas)
  await prisma.systemConfig.upsert({
    where: { id: "default" },
    update: {
      appCode: "24",
      personalFreeMaxDrawings: 100,
      personalFreeMaxDbBytes: BigInt(100 * MB_BYTES),
      corporateFreeMaxDrawings: 1000,
      corporateFreeMaxDbBytes: BigInt(1000 * MB_BYTES),
      personalPaidMaxDrawings: 5000,
      personalPaidMaxDbBytes: BigInt(10 * 1024 * MB_BYTES),
      corporatePaidMaxDrawings: 50000,
      corporatePaidMaxDbBytes: BigInt(100 * 1024 * MB_BYTES),
      defaultLanguage: "ja",
    },
    create: {
      id: "default",
      appCode: "24",
      personalFreeMaxDrawings: 100,
      personalFreeMaxDbBytes: BigInt(100 * MB_BYTES),
      corporateFreeMaxDrawings: 1000,
      corporateFreeMaxDbBytes: BigInt(1000 * MB_BYTES),
      personalPaidMaxDrawings: 5000,
      personalPaidMaxDbBytes: BigInt(10 * 1024 * MB_BYTES),
      corporatePaidMaxDrawings: 50000,
      corporatePaidMaxDbBytes: BigInt(100 * 1024 * MB_BYTES),
      defaultLanguage: "ja",
    },
  });

  // 2. Approved Sysadmin Device (for local/remote approved device verification)
  await prisma.adminApprovedDevice.upsert({
    where: { deviceId: "local-dev-approved-device" },
    update: {
      label: "開発検証用 承認済みワークステーション",
      approvedBy: "ryosuke.kamei@gmail.com",
      isActive: true,
    },
    create: {
      deviceId: "local-dev-approved-device",
      label: "開発検証用 承認済みワークステーション",
      approvedBy: "ryosuke.kamei@gmail.com",
      isActive: true,
    },
  });

  // 3. Ad Campaigns for Free Tier Plans
  const existingAds = await prisma.adCampaign.count();
  if (existingAds === 0) {
    await prisma.adCampaign.createMany({
      data: [
        {
          title: "FitCAD 有料プラン（デスクトップ .exe オフライン同期対応）",
          sponsorName: "FitCAD Official",
          bannerText: "現場地下や電波圏外でも単独動作する Tauri デスクトップ版＋広告非表示へアップグレード",
          targetUrl: "/settings",
          placement: "DASHBOARD_TOP",
          targetPlans: ["PERSONAL_FREE", "CORPORATE_FREE"],
          isActive: true,
          priority: 100,
        },
        {
          title: "建築施工管理シミュレーター MAC",
          sponsorName: "MAC Simulation",
          bannerText: "3D現場モデルで1級建築施工管理技士の躯体・仮設・工程管理を実践トレーニング",
          targetUrl: "https://mac-sim.com",
          placement: "EDITOR_SIDEBAR",
          targetPlans: ["PERSONAL_FREE", "CORPORATE_FREE"],
          isActive: true,
          priority: 80,
        },
      ],
    });
  }

  // 4. Personal Dev Tenant (1-person tenant: App 24 + Tenant 100001 = 24100001)
  const sampleCad1 = createDefaultCadDocument("1階 躯体納まり施工図", "S-101");
  const sampleBytes1 = jsonByteSize(sampleCad1);

  const personalTenant = await prisma.tenant.upsert({
    where: { tenantCode: "24100001" },
    update: {
      name: "個人検証ワークスペース（施工太郎）",
      tenantType: "PERSONAL",
      planType: "PERSONAL_FREE",
      maxBillableSeats: 1,
    },
    create: {
      appCode: "24",
      tenantNumber: "100001",
      tenantCode: "24100001",
      name: "個人検証ワークスペース（施工太郎）",
      tenantType: "PERSONAL",
      planType: "PERSONAL_FREE",
      defaultLanguage: "ja",
      maxBillableSeats: 1,
      featureFlags: {
        qrShareEnabled: true,
        jwwExportEnabled: true,
        dxfExportEnabled: true,
        desktopSyncReady: false,
      },
      brandSettings: {
        productTitle: "FitCAD",
        accentColor: "#2563eb",
      },
      externalIntegration: {
        ooicpPortalLinked: false,
      },
    },
  });

  const devPersonalUser = await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: personalTenant.id,
        email: "dev-personal@fitcadapp.local",
      },
    },
    update: {
      displayName: "施工太郎（個人プラン検証）",
      tenantRole: "ADMIN_AND_USER",
      systemRole: "NONE",
      isActive: true,
    },
    create: {
      tenantId: personalTenant.id,
      email: "dev-personal@fitcadapp.local",
      displayName: "施工太郎（個人プラン検証）",
      tenantRole: "ADMIN_AND_USER",
      systemRole: "NONE",
      preferredLanguage: "ja",
      preferredTheme: "system",
      defaultOutputPaperSize: "A3",
      defaultOutputScale: "1:100",
      isActive: true,
    },
  });

  await ensureWorkProjectForSeed(personalTenant.id);

  // Seed initial project, folder & drawing for personal dev user if empty
  let sampleProject = await prisma.project.findFirst({
    where: {
      tenantId: personalTenant.id,
      name: "大井町RC5階建 新築工事",
      isDefaultWork: false,
      deletedAt: null,
    },
  });
  if (!sampleProject) {
    sampleProject = await prisma.project.create({
      data: {
        tenantId: personalTenant.id,
        name: "大井町RC5階建 新築工事",
        isDefaultWork: false,
        sortOrder: 1,
      },
    });
  }

  let subFolder = await prisma.folder.findFirst({
    where: {
      tenantId: personalTenant.id,
      projectId: sampleProject.id,
      deletedAt: null,
    },
  });
  if (!subFolder) {
    subFolder = await prisma.folder.create({
      data: {
        tenantId: personalTenant.id,
        projectId: sampleProject.id,
        parentId: null,
        name: "01_躯体施工図",
        sortOrder: 1,
      },
    });

    const drawing = await prisma.drawing.create({
      data: {
        tenantId: personalTenant.id,
        projectId: sampleProject.id,
        folderId: subFolder.id,
        createdByUserId: devPersonalUser.id,
        title: "1階 躯体納まり施工図",
        drawingNumber: "S-101",
        scale: "1:100",
        paperSize: "A3",
        currentRevisionNo: 1,
        cadData: sampleCad1 as unknown as object,
        dataSizeBytes: sampleBytes1,
        contentHash: sha256Hex(sampleCad1),
      },
    });

    await prisma.drawingRevision.create({
      data: {
        drawingId: drawing.id,
        revisionNo: 1,
        comment: "初版作成（通り芯・柱・壁・スリーブ干渉チェック配置）",
        cadData: sampleCad1 as unknown as object,
        dataSizeBytes: sampleBytes1,
        createdById: devPersonalUser.id,
      },
    });

    await prisma.shareLink.upsert({
      where: { token: "demo-site-qr-s101-token" },
      update: {},
      create: {
        drawingId: drawing.id,
        token: "demo-site-qr-s101-token",
        label: "現場掲示用 QR図面リンク（1階躯体図）",
        isActive: true,
      },
    });

    await prisma.tenant.update({
      where: { id: personalTenant.id },
      data: {
        usedDrawingCount: 1,
        usedDbBytes: BigInt(sampleBytes1 * 2),
      },
    });
    await prisma.user.update({
      where: { id: devPersonalUser.id },
      data: {
        usedDrawingCount: 1,
        usedDbBytes: BigInt(sampleBytes1 * 2),
      },
    });
  }

  // 5. Corporate Sample Tenant (App 24 + Tenant 482915 = 24482915) with 3 corporate roles + Sysadmin account
  const corpTenant = await prisma.tenant.upsert({
    where: { tenantCode: "24482915" },
    update: {
      name: "施工管理株式会社",
      tenantType: "CORPORATE",
      planType: "CORPORATE_PAID",
      maxBillableSeats: 10,
      billingStatus: "PAID",
    },
    create: {
      appCode: "24",
      tenantNumber: "482915",
      tenantCode: "24482915",
      name: "施工管理株式会社",
      tenantType: "CORPORATE",
      planType: "CORPORATE_PAID",
      defaultLanguage: "ja",
      maxBillableSeats: 10,
      billingStatus: "PAID",
      lastPaymentConfirmedAt: new Date(),
      featureFlags: {
        qrShareEnabled: true,
        jwwExportEnabled: true,
        dxfExportEnabled: true,
        desktopSyncReady: true,
        ooicpSSO: true,
      },
      brandSettings: {
        productTitle: "FitCAD Enterprise",
        companyStampLabel: "施工管理株式会社 工事部",
      },
      externalIntegration: {
        ooicpPortalLinked: true,
        ooicpTenantRef: "ooicp-main",
      },
    },
  });

  const sysadminEmail = (
    process.env.INITIAL_SYSADMIN_EMAIL || "ryosuke.kamei@gmail.com"
  ).toLowerCase();

  // Role 1: 管理者兼務ユーザ (ADMIN_AND_USER -> 課金ID対象) + SYSADMIN
  const corpAdminUser = await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: corpTenant.id,
        email: sysadminEmail,
      },
    },
    update: {
      displayName: "システム最高管理者（兼 法人管理・CAD利用）",
      tenantRole: "ADMIN_AND_USER",
      systemRole: "SYSADMIN",
      externalMemberId: "ext-member-001",
      isActive: true,
    },
    create: {
      tenantId: corpTenant.id,
      email: sysadminEmail,
      displayName: "システム最高管理者（兼 法人管理・CAD利用）",
      tenantRole: "ADMIN_AND_USER",
      systemRole: "SYSADMIN",
      preferredLanguage: "ja",
      defaultOutputPaperSize: "A3",
      defaultOutputScale: "1:100",
      externalMemberId: "ext-member-001",
      allocatedMaxDrawings: 5000,
      allocatedMaxDbBytes: BigInt(2048 * MB_BYTES),
      isActive: true,
    },
  });

  // Role 2: 利用ユーザ (CAD_USER -> 課金ID対象)
  const corpCadUser = await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: corpTenant.id,
        email: "cad-engineer@sekou-kanri.example.jp",
      },
    },
    update: {
      displayName: "現場主任 佐藤（CAD利用専任）",
      tenantRole: "CAD_USER",
      externalMemberId: "ext-member-002",
      isActive: true,
    },
    create: {
      tenantId: corpTenant.id,
      email: "cad-engineer@sekou-kanri.example.jp",
      displayName: "現場主任 佐藤（CAD利用専任）",
      tenantRole: "CAD_USER",
      systemRole: "NONE",
      preferredLanguage: "ja",
      defaultOutputPaperSize: "A3",
      defaultOutputScale: "1:100",
      externalMemberId: "ext-member-002",
      allocatedMaxDrawings: 2000,
      allocatedMaxDbBytes: BigInt(1024 * MB_BYTES),
      isActive: true,
    },
  });

  // Role 3: 管理者ユーザ (ADMIN_ONLY -> 管理設定のみ・CAD利用権なし・課金ID対象外)
  const corpViewerAdmin = await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: corpTenant.id,
        email: "accounting-admin@sekou-kanri.example.jp",
      },
    },
    update: {
      displayName: "総務経理 鈴木（管理のみ・課金対象外）",
      tenantRole: "ADMIN_ONLY",
      externalMemberId: "ext-member-003",
      isActive: true,
    },
    create: {
      tenantId: corpTenant.id,
      email: "accounting-admin@sekou-kanri.example.jp",
      displayName: "総務経理 鈴木（管理のみ・課金対象外）",
      tenantRole: "ADMIN_ONLY",
      systemRole: "NONE",
      preferredLanguage: "ja",
      defaultOutputPaperSize: "A3",
      defaultOutputScale: "1:100",
      externalMemberId: "ext-member-003",
      isActive: true,
    },
  });

  // Ensure default work project + sample externally synced project for Corporate Tenant
  await ensureWorkProjectForSeed(corpTenant.id);

  const syncedCorpProject = await prisma.project.upsert({
    where: {
      tenantId_externalProjectId: {
        tenantId: corpTenant.id,
        externalProjectId: "portal-proj-shinagawa-2026",
      },
    },
    update: {
      name: "品川駅前オフィスビル改修工事",
      externalSiteCode: "SITE-2026-014",
      externalSyncedAt: new Date(),
      deletedAt: null,
    },
    create: {
      tenantId: corpTenant.id,
      name: "品川駅前オフィスビル改修工事",
      isDefaultWork: false,
      externalProjectId: "portal-proj-shinagawa-2026",
      externalSiteCode: "SITE-2026-014",
      externalSyncedAt: new Date(),
    },
  });

  await prisma.projectMember.deleteMany({
    where: { projectId: syncedCorpProject.id },
  });
  await prisma.projectMember.createMany({
    data: [
      {
        projectId: syncedCorpProject.id,
        userId: corpAdminUser.id,
        role: "EDITOR",
        externalMemberId: "ext-member-001",
      },
      {
        projectId: syncedCorpProject.id,
        userId: corpCadUser.id,
        role: "EDITOR",
        externalMemberId: "ext-member-002",
      },
      {
        projectId: syncedCorpProject.id,
        userId: corpViewerAdmin.id,
        role: "VIEWER_COMMENTER",
        externalMemberId: "ext-member-003",
      },
    ],
  });

  // Seed Corporate Billing Record (2 billable seats out of 3 users!)
  await prisma.corporateBillingRecord.upsert({
    where: {
      tenantId_billingMonth: {
        tenantId: corpTenant.id,
        billingMonth: "2026-12",
      },
    },
    update: {
      billableSeats: 2,
      amountYen: 6000,
      status: "PAID",
    },
    create: {
      tenantId: corpTenant.id,
      billingMonth: "2026-12",
      billableSeats: 2,
      amountYen: 6000,
      status: "PAID",
      paidAt: new Date(),
      confirmedBy: sysadminEmail,
      note: "管理者兼務1名 + 利用ユーザ1名 = 課金対象2シート（管理専任1名は課金対象外）",
    },
  });

  // Seed sample drawing in Corporate Tenant
  const corpDrawingsCount = await prisma.drawing.count({
    where: { tenantId: corpTenant.id, deletedAt: null },
  });
  if (corpDrawingsCount === 0) {
    const corpFolder = await prisma.folder.create({
      data: {
        tenantId: corpTenant.id,
        projectId: syncedCorpProject.id,
        name: "01_設備総合図",
        sortOrder: 1,
      },
    });
    const corpCad = createDefaultCadDocument("基準階 天井設備納まり総合図", "M-201");
    const corpBytes = jsonByteSize(corpCad);
    const corpDrawing = await prisma.drawing.create({
      data: {
        tenantId: corpTenant.id,
        projectId: syncedCorpProject.id,
        folderId: corpFolder.id,
        createdByUserId: corpAdminUser.id,
        title: "基準階 天井設備納まり総合図",
        drawingNumber: "M-201",
        scale: "1:100",
        paperSize: "A2",
        currentRevisionNo: 1,
        cadData: corpCad as unknown as object,
        dataSizeBytes: corpBytes,
        contentHash: sha256Hex(corpCad),
      },
    });
    await prisma.drawingRevision.create({
      data: {
        drawingId: corpDrawing.id,
        revisionNo: 1,
        comment: "初版登録",
        cadData: corpCad as unknown as object,
        dataSizeBytes: corpBytes,
        createdById: corpAdminUser.id,
      },
    });
    await prisma.tenant.update({
      where: { id: corpTenant.id },
      data: {
        usedDrawingCount: 1,
        usedDbBytes: BigInt(corpBytes * 2),
      },
    });
  }

  console.log("[seed] Completed successfully.");
}

main()
  .catch((err) => {
    console.error("[seed] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
