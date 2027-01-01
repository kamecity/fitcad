"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import {
  type FourPlanCategory,
} from "@/lib/plans";
import {
  ALL_UNIFIED_PLAN_CODES,
  DEFAULT_UNIFIED_PLAN_QUOTAS,
  formatSysadminPlanWithKana,
  getSysadminPlanKana,
  getSysadminPlanLabel,
  normalizeSysadminPlanCode,
  SYSADMIN_PLAN_OPTIONS,
  type UnifiedPlanCode,
  type UnifiedPlanQuotaDefault,
} from "@/lib/sysadmin-plans";
import {
  calculateContractPricingBreakdown,
  CONTRACT_APPLY_TIMING_LABELS,
  CONTRACT_BILLING_CYCLE_LABELS,
  CONTRACT_PAYMENT_LABELS,
  CONTRACT_PAYMENT_SHORT_LABELS,
  formatYen,
  isContractPriceIncrease,
  resolveEffectiveMonthlyYen,
  resolveStandardMonthlyYen,
  type ContractApplyTiming,
  type ContractBillingCycle,
  type ContractPaymentMethod,
  type DiscountDurationType,
  type DiscountKind,
  type TenantContractConfig,
} from "@/lib/tenant-contract";
import { SysadminPartnersPanel } from "./SysadminPartnersPanel";
import { SysadminAnalyticsPanel } from "./SysadminAnalyticsPanel";
import {
  CANONICAL_PLAN_IDS,
  CANONICAL_PLAN_SPECS,
  type CanonicalPlanId,
  type ClientPlanEntitlements,
} from "@/lib/plan-entitlements";
import { DEFAULT_LEGAL_NOTICE, type LegalNoticeConfig } from "@/lib/legal";
import {
  getInquiryCategoryLabel,
  INQUIRY_STATUS_BADGE_CLASSES,
  INQUIRY_STATUS_LABELS,
  type InquiryStatusValue,
} from "@/lib/inquiries";
import type { MailerStatus } from "@/lib/mailer";

interface SysInquiryReply {
  id: string;
  inquiryId: string;
  subject: string;
  body: string;
  sentByEmail: string;
  deliveryStatus: string;
  providerName: string;
  providerMsgId: string | null;
  errorMessage: string | null;
  sentAt: string;
}

interface InquiryForwardLogRow {
  id: string;
  sentAt: string;
  targetEmail: string;
  trigger: "AUTO" | "MANUAL";
  status: "SENT" | "FAILED" | "RECORD_ONLY" | "SKIPPED_LOOP";
  provider: string;
  errorMessage?: string | null;
}

interface InquiryForwardConfig {
  forwardToEmail: string;
  autoForwardEnabled: boolean;
  defaultThreadExpiryDays: number;
}

interface SysInquiryRow {
  id: string;
  email: string;
  name: string;
  companyName: string;
  category: string;
  subject: string;
  body: string;
  status: InquiryStatusValue;
  internalMemo?: string;
  threadToken?: string;
  threadUrl?: string;
  threadExpiresAt?: string | null;
  forwardLogs?: InquiryForwardLogRow[];
  createdAt: string;
  updatedAt: string;
  replies: SysInquiryReply[];
}

interface SysInquiriesPayload {
  inquiries: SysInquiryRow[];
  counts: { ALL: number; OPEN: number; IN_PROGRESS: number; CLOSED: number };
  mailerStatus: MailerStatus;
  forwardConfig?: InquiryForwardConfig;
}

interface SysTenantMember {
  membershipId: string;
  userId: string;
  displayName: string;
  email: string;
  role: string;
  membershipStatus: string;
  isSuspended: boolean;
  lastLoginAt: string | null;
}

interface DirectoryRow {
  membershipId: string;
  userId: string;
  userName: string;
  email: string;
  isSuspended: boolean;
  lastLoginAt: string | null;
  role: "OWNER" | "ADMIN" | "MEMBER";
  membershipStatus: "ACTIVE" | "INVITED" | "REVOKED";
  tenantId: string;
  tenantName: string;
  tenantNumber: string;
  tenantCode: string;
  tenantType: "PERSONAL" | "CORPORATE";
  tenantActive: boolean;
  fourCategory: FourPlanCategory;
  fourCategoryLabel: string;
  planCode: string;
  planName: string;
  seatLimit: number;
  usedDrawingCount: number;
  maxDrawings: number;
  usedDbMb: number;
  storageLimitMb: number;
  clashCheckUsedCount: number;
  clashCheckMonthlyLimit: number | null;
  stripeStatus: string;
  currentPeriodEnd: string | null;
}

interface SysTenantRow {
  id: string;
  tenantCode: string;
  tenantNumber: string;
  name: string;
  tenantType: string;
  planType: string;
  planCode: string;
  planName: string;
  fourCategory: FourPlanCategory;
  fourCategoryLabel: string;
  isActive: boolean;
  billingStatus: string;
  stripeStatus: string;
  currentPeriodEnd: string | null;
  billableSeats: number;
  seatLimit: number;
  maxBillableSeats: number;
  storageLimitMb: number;
  clashCheckMonthlyLimit: number | null;
  clashCheckUsedCount: number;
  apiEnabled: boolean;
  apiKeyPrefix: string | null;
  hasApiKey: boolean;
  apiAllowedIps: string[];
  totalUsers: number;
  usedDrawingCount: number;
  usedDbBytes: number;
  quotaOverrideDrawings: number | null;
  quotaOverrideDbMb: number | null;
  effectiveMaxDrawings: number;
  effectiveMaxDbMb: number;
  contractBilling?: TenantContractConfig;
  planControl?: ClientPlanEntitlements;
  effectiveMonthlyYen?: number;
  brandProductTitle: string;
  ooicpTenantRef: string;
  users: Array<{
    id: string;
    email: string;
    displayName: string;
    tenantRole: string;
    isActive: boolean;
    isSuspended: boolean;
    lastLoginAt: string | null;
    isBillable: boolean;
  }>;
  members: SysTenantMember[];
}

interface SysOverview {
  systemConfig: {
    appCode: string;
    externalApiEnabled: boolean;
    personalFreeMaxDrawings: number;
    personalFreeMaxDbMb: number;
    corporateFreeMaxDrawings: number;
    corporateFreeMaxDbMb: number;
    personalPaidMaxDrawings: number;
    personalPaidMaxDbMb: number;
    corporatePaidMaxDrawings: number;
    corporatePaidMaxDbMb: number;
    planDefaults?: Record<UnifiedPlanCode, UnifiedPlanQuotaDefault>;
  };
  legalNotice: LegalNoticeConfig;
  tenants: SysTenantRow[];
  directoryRows: DirectoryRow[];
  billingRecords: Array<{
    id: string;
    tenantId: string;
    tenantCode: string;
    tenantName: string;
    billingMonth: string;
    billableSeats: number;
    amountYen: number;
    status: string;
    note: string | null;
  }>;
  ads: Array<{
    id: string;
    title: string;
    sponsorName: string;
    bannerText: string;
    targetUrl: string;
    placement: string;
    isActive: boolean;
    priority: number;
  }>;
  devices: Array<{
    id: string;
    deviceId: string;
    label: string;
    approvedBy: string | null;
    isActive: boolean;
  }>;
}

const PLAN_BADGE_STYLES: Record<UnifiedPlanCode, string> = {
  CORP_FREE: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  CORP_MINI: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  CORP_BASIC: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  CORP_STANDARD: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
  CORP_PRO: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300",
  PERSONAL_MAX: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300",
};

export function SysadminClient({
  sysadminUser,
}: {
  sysadminUser: {
    displayName: string;
    email: string;
  };
}) {
  const router = useRouter();
  const [data, setData] = useState<SysOverview | null>(null);
  const [activeTab, setActiveTab] = useState<
    "directory" | "partners" | "inquiries" | "analytics" | "api_gateway" | "quotas" | "billing" | "ads" | "devices" | "legal"
  >("directory");
  const [msg, setMsg] = useState<string | null>(null);

  // 4-Plan Multi-Select, Unified Search & Accordion
  const [selectedPlans, setSelectedPlans] = useState<Set<UnifiedPlanCode>>(
    () => new Set(ALL_UNIFIED_PLAN_CODES)
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedTenantIds, setExpandedTenantIds] = useState<Set<string>>(
    () => new Set()
  );
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [editingPlanCode, setEditingPlanCode] =
    useState<UnifiedPlanCode>("CORP_FREE");
  const [editingSeatLimit, setEditingSeatLimit] = useState("2");
  const [editingDrwLimit, setEditingDrwLimit] = useState("");
  const [editingMbLimit, setEditingMbLimit] = useState("");
  const [editingClashLimit, setEditingClashLimit] = useState("");
  const [editingCanonicalPlan, setEditingCanonicalPlan] =
    useState<CanonicalPlanId>("free");
  const [editingEditorSeats, setEditingEditorSeats] = useState("1");
  const [editingViewerSeats, setEditingViewerSeats] = useState("0");
  const [editingExtraQuotaUnits, setEditingExtraQuotaUnits] = useState("0");
  const [editingUnlimitedOverride, setEditingUnlimitedOverride] =
    useState(false);
  const [savingQuota, setSavingQuota] = useState(false);

  // Create Tenant Modal state
  const [showCreateTenantModal, setShowCreateTenantModal] = useState(false);
  const [creatingTenant, setCreatingTenant] = useState(false);
  const [createTenantError, setCreateTenantError] = useState<string | null>(null);

  // Contract & Pricing Change Modal state
  const [contractModalTenantId, setContractModalTenantId] = useState<
    string | null
  >(null);
  const [contractPlanCode, setContractPlanCode] =
    useState<UnifiedPlanCode>("CORP_FREE");
  const [contractPriceMode, setContractPriceMode] = useState<
    "standard" | "custom"
  >("standard");
  const [contractCustomYen, setContractCustomYen] = useState<string>("0");
  const [contractPaymentMethod, setContractPaymentMethod] =
    useState<ContractPaymentMethod>("card");
  const [contractBillingCycle, setContractBillingCycle] =
    useState<ContractBillingCycle>("month_end");
  const [contractDiscountKind, setContractDiscountKind] =
    useState<DiscountKind>("none");
  const [contractDiscountValue, setContractDiscountValue] = useState("0");
  const [contractDiscountDuration, setContractDiscountDuration] =
    useState<DiscountDurationType>("forever");
  const [contractDiscountMonths, setContractDiscountMonths] = useState("6");
  const [contractDiscountExpiresAt, setContractDiscountExpiresAt] = useState("");
  const [contractDiscountReason, setContractDiscountReason] = useState("");
  const [contractPartnerId, setContractPartnerId] = useState("");
  const [contractWholesaleOverride, setContractWholesaleOverride] = useState("");
  const [contractInvoiceEnabled, setContractInvoiceEnabled] = useState(false);
  const [partnerOptions, setPartnerOptions] = useState<
    Array<{ id: string; companyName: string; slug: string }>
  >([]);

  useEffect(() => {
    void fetch("/api/sysadmin/partners")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { partners?: Array<{ id: string; companyName: string; slug: string }> } | null) => {
        if (json?.partners) {
          setPartnerOptions(
            json.partners.map((p) => ({
              id: p.id,
              companyName: p.companyName,
              slug: p.slug,
            }))
          );
        }
      })
      .catch(() => {});
  }, [activeTab, contractModalTenantId]);
  const [contractApplyTiming, setContractApplyTiming] =
    useState<ContractApplyTiming>("immediate");
  const [contractNotifiedConfirmed, setContractNotifiedConfirmed] =
    useState(false);
  const [contractMemo, setContractMemo] = useState("");
  const [savingContract, setSavingContract] = useState(false);
  const [contractError, setContractError] = useState<string | null>(null);

  // Add User Modal state
  const [addUserModalTenantId, setAddUserModalTenantId] = useState<string | null>(null);
  const [addUserName, setAddUserName] = useState("");
  const [addUserEmail, setAddUserEmail] = useState("");
  const [addUserRole, setAddUserRole] = useState<"OWNER" | "ADMIN" | "MEMBER">("MEMBER");
  const [addUserAllowOverLimit, setAddUserAllowOverLimit] = useState(false);
  const [addingUser, setAddingUser] = useState(false);
  const [addUserError, setAddUserError] = useState<string | null>(null);

  // Newly issued API key banner (shown once!)
  const [newlyIssuedKey, setNewlyIssuedKey] = useState<{
    tenantName: string;
    rawKey: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // New tenant issuance state
  const [newName, setNewName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminName, setNewAdminName] = useState("契約管理者");
  const [newPlanCode, setNewPlanCode] = useState("CORP_FREE");
  const [newMaxUsers, setNewMaxUsers] = useState(2);

  // Legal notice editor state
  const [legalForm, setLegalForm] = useState<LegalNoticeConfig>(DEFAULT_LEGAL_NOTICE);
  const [savingLegal, setSavingLegal] = useState(false);

  // Inquiries management state
  const [inquiriesData, setInquiriesData] = useState<SysInquiriesPayload | null>(null);
  const [inquiryStatusFilter, setInquiryStatusFilter] = useState<"ALL" | InquiryStatusValue>("ALL");
  const [inquirySearch, setInquirySearch] = useState("");
  const [selectedInquiryId, setSelectedInquiryId] = useState<string | null>(null);
  const [replySubject, setReplySubject] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [replyNextStatus, setReplyNextStatus] = useState<InquiryStatusValue>("IN_PROGRESS");
  const [replyExpiryDays, setReplyExpiryDays] = useState("30");
  const [internalMemoDraft, setInternalMemoDraft] = useState("");
  const [forwardEmailDraft, setForwardEmailDraft] = useState("");
  const [autoForwardDraft, setAutoForwardDraft] = useState(false);
  const [defaultExpiryDraft, setDefaultExpiryDraft] = useState("30");
  const [manualForwardTo, setManualForwardTo] = useState("");
  const [copiedThreadUrl, setCopiedThreadUrl] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingInquiryStatus, setUpdatingInquiryStatus] = useState(false);

  const loadInquiries = useCallback(async () => {
    const params = new URLSearchParams();
    if (inquiryStatusFilter !== "ALL") params.set("status", inquiryStatusFilter);
    if (inquirySearch.trim()) params.set("q", inquirySearch.trim());
    const qs = params.toString();
    const res = await fetch(`/api/sysadmin/inquiries${qs ? `?${qs}` : ""}`);
    if (res.ok) {
      const json = (await res.json()) as SysInquiriesPayload;
      setInquiriesData(json);
      if (json.forwardConfig) {
        setForwardEmailDraft(json.forwardConfig.forwardToEmail || "");
        setAutoForwardDraft(Boolean(json.forwardConfig.autoForwardEnabled));
        setDefaultExpiryDraft(String(json.forwardConfig.defaultThreadExpiryDays || 30));
      }
    }
  }, [inquiryStatusFilter, inquirySearch]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (inquiryStatusFilter !== "ALL") params.set("status", inquiryStatusFilter);
    if (inquirySearch.trim()) params.set("q", inquirySearch.trim());
    const qs = params.toString();
    void fetch(`/api/sysadmin/inquiries${qs ? `?${qs}` : ""}`).then(async (res) => {
      if (!active || !res.ok) return;
      const json = (await res.json()) as SysInquiriesPayload;
      setInquiriesData(json);
      if (json.forwardConfig) {
        setForwardEmailDraft(json.forwardConfig.forwardToEmail || "");
        setAutoForwardDraft(Boolean(json.forwardConfig.autoForwardEnabled));
        setDefaultExpiryDraft(String(json.forwardConfig.defaultThreadExpiryDays || 30));
      }
    });
    return () => {
      active = false;
    };
  }, [inquiryStatusFilter, inquirySearch]);

  const selectedInquiry = useMemo(() => {
    if (!inquiriesData || !selectedInquiryId) return null;
    return inquiriesData.inquiries.find((i) => i.id === selectedInquiryId) || null;
  }, [inquiriesData, selectedInquiryId]);

  const handleSelectInquiry = (inq: SysInquiryRow) => {
    setSelectedInquiryId(inq.id);
    setReplySubject(inq.subject.startsWith("Re:") ? inq.subject : `Re: ${inq.subject}`);
    setReplyBody("");
    setReplyNextStatus(inq.status === "OPEN" ? "IN_PROGRESS" : inq.status);
    setInternalMemoDraft(inq.internalMemo || "");
    setCopiedThreadUrl(false);
  };

  const handleSaveForwardConfig = async () => {
    setUpdatingInquiryStatus(true);
    setMsg(null);
    try {
      const res = await fetch("/api/sysadmin/inquiries", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          forwardToEmail: forwardEmailDraft.trim(),
          autoForwardEnabled: autoForwardDraft,
          defaultThreadExpiryDays: Math.max(1, Math.min(365, Math.floor(Number(defaultExpiryDraft) || 30))),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsg(json.error || "転送設定の保存に失敗しました");
        return;
      }
      setMsg("お問い合わせ転送設定を保存しました");
      await loadInquiries();
    } finally {
      setUpdatingInquiryStatus(false);
    }
  };

  const handleSaveInquiryMemo = async (inquiryId: string) => {
    setUpdatingInquiryStatus(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/sysadmin/inquiries/${inquiryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ internalMemo: internalMemoDraft }),
      });
      if (res.ok) {
        setMsg("内部メモを保存しました");
        await loadInquiries();
      } else {
        setMsg("内部メモの保存に失敗しました");
      }
    } finally {
      setUpdatingInquiryStatus(false);
    }
  };

  const handleManualForward = async (inquiryId: string) => {
    setUpdatingInquiryStatus(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/sysadmin/inquiries/${inquiryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "forward",
          ...(manualForwardTo.trim() ? { forwardToEmail: manualForwardTo.trim() } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        forwardResult?: { status: string; errorMessage?: string | null };
      };
      if (res.ok) {
        const st = json.forwardResult?.status;
        setMsg(
          st === "SENT"
            ? "指定アドレスへ転送通知を送信しました（DBデータ保持）"
            : st === "SKIPPED_LOOP"
              ? "ループまたは自動応答を検知したため転送をスキップしました"
              : st === "FAILED"
                ? `転送に失敗しました（${json.forwardResult?.errorMessage || "エラー"}）`
                : "転送ログを記録しました（メール送信未設定）"
        );
        await loadInquiries();
      } else {
        setMsg("手動転送の実行に失敗しました");
      }
    } finally {
      setUpdatingInquiryStatus(false);
    }
  };

  const handleUpdateInquiryStatus = async (
    inquiryId: string,
    nextStatus: InquiryStatusValue
  ) => {
    setUpdatingInquiryStatus(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/sysadmin/inquiries/${inquiryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setMsg(`問い合わせステータスを「${INQUIRY_STATUS_LABELS[nextStatus]}」に更新しました`);
        await loadInquiries();
      } else {
        setMsg("ステータスの更新に失敗しました");
      }
    } finally {
      setUpdatingInquiryStatus(false);
    }
  };

  const handleSendInquiryReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInquiry || !replySubject.trim() || !replyBody.trim()) return;
    setSendingReply(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/sysadmin/inquiries/${selectedInquiry.id}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: replySubject.trim(),
          body: replyBody.trim(),
          nextStatus: replyNextStatus,
          threadExpiryDays: Math.max(1, Math.min(365, Math.floor(Number(replyExpiryDays) || 30))),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        delivery?: { delivered: boolean; status: string; note?: string | null; errorMessage?: string | null };
      };
      if (!res.ok || !json.ok) {
        setMsg(json.error || "返信処理に失敗しました");
        return;
      }
      setReplyBody("");
      if (json.delivery?.delivered) {
        setMsg("送信者宛にメール返信を送信し、履歴を保存しました");
      } else if (json.delivery?.note) {
        setMsg(json.delivery.note);
      } else if (json.delivery?.errorMessage) {
        setMsg(`メール送信に失敗しましたが履歴は保存しました: ${json.delivery.errorMessage}`);
      } else {
        setMsg("返信内容を保存しました");
      }
      await loadInquiries();
    } finally {
      setSendingReply(false);
    }
  };

  // Bulk quota state
  const [bulkPlan, setBulkPlan] = useState<UnifiedPlanCode>("CORP_FREE");
  const [bulkDrawings, setBulkDrawings] = useState("");
  const [bulkDbMb, setBulkDbMb] = useState("");

  // Billing reconciliation state
  const [billTenantId, setBillTenantId] = useState("");
  const [billMonth, setBillMonth] = useState("2026-12");
  const [billAmount, setBillAmount] = useState("6000");
  const [billNote, setBillNote] = useState("銀行振込入金消込済");

  // Ad state
  const [adTitle, setAdTitle] = useState("");
  const [adSponsor, setAdSponsor] = useState("FitCAD Partner");
  const [adText, setAdText] = useState("");
  const [adUrl, setAdUrl] = useState("/settings");

  // Device state
  const [devId, setDevId] = useState("");
  const [devLabel, setDevLabel] = useState("");

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/sysadmin/overview");
    if (res.ok) {
      const json = (await res.json()) as SysOverview;
      setData(json);
      if (json.legalNotice) {
        setLegalForm(json.legalNotice);
      }
      if (!billTenantId && json.tenants.length > 0) {
        setBillTenantId(json.tenants[0].id);
      }
    }
  }, [billTenantId]);

  useEffect(() => {
    let active = true;
    void fetch("/api/sysadmin/overview").then(async (res) => {
      if (!active || !res.ok) return;
      const json = (await res.json()) as SysOverview;
      setData(json);
      if (json.legalNotice) {
        setLegalForm(json.legalNotice);
      }
      if (json.tenants.length > 0) {
        setBillTenantId((prev) => prev || json.tenants[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const togglePlanFilter = (planCode: UnifiedPlanCode) => {
    setSelectedPlans((prev) => {
      const next = new Set(prev);
      if (next.has(planCode)) next.delete(planCode);
      else next.add(planCode);
      return next;
    });
  };

  const toggleTenantExpanded = (tenantId: string) => {
    setExpandedTenantIds((prev) => {
      const next = new Set(prev);
      if (next.has(tenantId)) next.delete(tenantId);
      else next.add(tenantId);
      return next;
    });
  };

  const tenantMap = useMemo(() => {
    const map = new Map<string, SysTenantRow>();
    for (const t of data?.tenants || []) {
      map.set(t.id, t);
    }
    return map;
  }, [data]);

  const filteredTenants = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.tenants.filter((t) => {
      const unified = normalizeSysadminPlanCode(t.planCode);
      if (!selectedPlans.has(unified)) return false;
      if (!q) return true;
      if (
        t.name.toLowerCase().includes(q) ||
        t.tenantNumber.toLowerCase().includes(q) ||
        t.tenantCode.toLowerCase().includes(q) ||
        getSysadminPlanLabel(t.planCode).toLowerCase().includes(q) ||
        getSysadminPlanKana(t.planCode).toLowerCase().includes(q)
      ) {
        return true;
      }
      return (t.members || []).some(
        (m) =>
          m.displayName.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q)
      );
    });
  }, [data, selectedPlans, searchQuery]);

  const handleSaveLegalNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLegal(true);
    setMsg(null);
    try {
      const res = await fetch("/api/sysadmin/legal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(legalForm),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        legalNotice?: LegalNoticeConfig;
        error?: string;
      };
      if (!res.ok || !out.ok) {
        setMsg(out.error || "特商法表記の保存に失敗しました。");
        return;
      }
      if (out.legalNotice) {
        setLegalForm(out.legalNotice);
      }
      setMsg("特定商取引法に基づく表記を保存し、公開ページへ即時反映しました。");
    } finally {
      setSavingLegal(false);
    }
  };

  const handleIssueTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setCreateTenantError(null);
    setCreatingTenant(true);
    try {
      const res = await fetch("/api/sysadmin/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName,
          planCode: newPlanCode,
          adminEmail: newAdminEmail,
          adminName: newAdminName,
          maxUsers: Math.max(1, newMaxUsers),
        }),
      });
      const out = (await res.json()) as {
        ok?: boolean;
        tenant?: { tenantCode: string };
        error?: string;
      };
      if (!res.ok) {
        setCreateTenantError(out.error || "発行に失敗しました");
        return;
      }
      setNewName("");
      setNewAdminEmail("");
      setNewAdminName("契約管理者");
      setNewPlanCode("CORP_FREE");
      setNewMaxUsers(2);
      setShowCreateTenantModal(false);
      setMsg(`8桁テナントコード ${out.tenant?.tenantCode} を新規発行しました。`);
      await loadOverview();
    } finally {
      setCreatingTenant(false);
    }
  };

  const handleImpersonate = async (userId: string) => {
    const res = await fetch("/api/sysadmin/impersonate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId: userId }),
    });
    if (res.ok) {
      router.push("/projects");
      router.refresh();
    }
  };

  const handleToggleSuspendUser = async (userId: string, nextSuspend: boolean) => {
    setMsg(null);
    const res = await fetch(`/api/sysadmin/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isSuspended: nextSuspend }),
    });
    const out = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMsg(out.error || "アカウント状態の変更に失敗しました。");
      return;
    }
    setMsg(
      nextSuspend
        ? "対象ユーザーアカウントを一時停止しました。"
        : "対象ユーザーアカウントを再開しました。"
    );
    await loadOverview();
  };

  const handlePatchTenant = async (
    tenantId: string,
    patch: Record<string, unknown>,
    tenantNameForKey?: string
  ): Promise<boolean> => {
    setMsg(null);
    const res = await fetch(`/api/sysadmin/tenants/${tenantId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const out = (await res.json()) as {
      ok?: boolean;
      issuedApiKey?: string | null;
      error?: string;
    };
    if (!res.ok) {
      setMsg(out.error || "テナント設定の更新に失敗しました。");
      return false;
    }
    if (out.issuedApiKey) {
      setNewlyIssuedKey({
        tenantName: tenantNameForKey || tenantId,
        rawKey: out.issuedApiKey,
      });
      setCopiedKey(false);
    }
    setMsg("テナント設定を更新しました。");
    await loadOverview();
    return true;
  };

  const handleToggleGlobalExternalApi = async (nextEnabled: boolean) => {
    setMsg(null);
    const res = await fetch("/api/sysadmin/api-config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ externalApiEnabled: nextEnabled }),
    });
    if (res.ok) {
      setMsg(
        nextEnabled
          ? "外部API全体スイッチを ON（公開）にしました。"
          : "外部API全体スイッチを OFF（外部リクエストを受け付けない設定）にしました。"
      );
      await loadOverview();
    }
  };

  const handleSaveSystemDefaults = async () => {
    if (!data) return;
    const planDefaults = data.systemConfig.planDefaults ?? DEFAULT_UNIFIED_PLAN_QUOTAS;
    const res = await fetch("/api/sysadmin/quotas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "system_defaults",
        planDefaults,
      }),
    });
    if (res.ok) {
      setMsg("システム全体デフォルト上限（第1層）を更新しました。");
      await loadOverview();
    }
  };

  const handleBulkPlanOverride = async () => {
    const res = await fetch("/api/sysadmin/quotas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "bulk_plan_override",
        targetPlanCode: bulkPlan,
        bulkMaxDrawings: bulkDrawings ? Number(bulkDrawings) : null,
        bulkMaxDbMb: bulkDbMb ? Number(bulkDbMb) : null,
      }),
    });
    if (res.ok) {
      setMsg(
        `${getSysadminPlanLabel(bulkPlan)} テナントへ第2層上限の一括変更を適用しました。`
      );
      await loadOverview();
    }
  };

  const openEditTenantPanel = (tenant: SysTenantRow) => {
    setEditingTenantId(tenant.id);
    setEditingPlanCode(normalizeSysadminPlanCode(tenant.planCode));
    setEditingSeatLimit(String(tenant.seatLimit));
    setEditingDrwLimit(
      tenant.quotaOverrideDrawings !== null && tenant.quotaOverrideDrawings !== undefined
        ? String(tenant.quotaOverrideDrawings)
        : ""
    );
    setEditingMbLimit(
      tenant.quotaOverrideDbMb !== null && tenant.quotaOverrideDbMb !== undefined
        ? String(tenant.quotaOverrideDbMb)
        : ""
    );
    setEditingClashLimit(
      tenant.clashCheckMonthlyLimit !== null && tenant.clashCheckMonthlyLimit !== undefined
        ? String(tenant.clashCheckMonthlyLimit)
        : ""
    );
    setEditingCanonicalPlan(tenant.planControl?.plan || "free");
    setEditingEditorSeats(
      String(tenant.planControl?.editorSeats ?? tenant.seatLimit ?? 1)
    );
    setEditingViewerSeats(String(tenant.planControl?.viewerSeats ?? 0));
    setEditingExtraQuotaUnits(String(tenant.planControl?.extraQuotaUnits ?? 0));
    setEditingUnlimitedOverride(
      Boolean(tenant.planControl?.isUnlimitedOverride)
    );
  };

  const openCreateTenantModal = () => {
    setCreateTenantError(null);
    setNewName("");
    setNewAdminEmail("");
    setNewAdminName("契約管理者");
    setNewPlanCode("CORP_FREE");
    setNewMaxUsers(2);
    setShowCreateTenantModal(true);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (contractModalTenantId) {
        if (!savingContract) setContractModalTenantId(null);
      } else if (addUserModalTenantId) {
        if (!addingUser) setAddUserModalTenantId(null);
      } else if (editingTenantId) {
        if (!savingQuota) setEditingTenantId(null);
      } else if (showCreateTenantModal) {
        if (!creatingTenant) setShowCreateTenantModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    contractModalTenantId,
    savingContract,
    addUserModalTenantId,
    addingUser,
    editingTenantId,
    savingQuota,
    showCreateTenantModal,
    creatingTenant,
  ]);

  const openAddUserModal = (tenant: SysTenantRow) => {
    setAddUserModalTenantId(tenant.id);
    setAddUserName("");
    setAddUserEmail("");
    setAddUserRole("MEMBER");
    setAddUserAllowOverLimit(false);
    setAddUserError(null);
  };

  const handleAddUserToTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addUserModalTenantId) return;
    setAddingUser(true);
    setAddUserError(null);
    setMsg(null);
    try {
      const targetId = addUserModalTenantId;
      const res = await fetch(`/api/sysadmin/tenants/${targetId}/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: addUserName,
          email: addUserEmail,
          role: addUserRole,
          allowOverLimit: addUserAllowOverLimit,
        }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        member?: { displayName: string; email: string };
      };
      if (!res.ok || !out.ok) {
        setAddUserError(out.error || "ユーザーの追加に失敗しました。");
        return;
      }
      setAddUserModalTenantId(null);
      setExpandedTenantIds((prev) => new Set([...prev, targetId]));
      setMsg(
        `ユーザー「${out.member?.displayName || addUserName}」を追加しました。`
      );
      await loadOverview();
    } finally {
      setAddingUser(false);
    }
  };

  const openContractModal = (tenant: SysTenantRow) => {
    const normalizedPlan = normalizeSysadminPlanCode(tenant.planCode);
    const cb = tenant.contractBilling;
    const hasCustom =
      typeof cb?.customMonthlyPriceYen === "number" &&
      cb.customMonthlyPriceYen >= 0;
    setContractModalTenantId(tenant.id);
    setContractPlanCode(normalizedPlan);
    setContractPriceMode(hasCustom ? "custom" : "standard");
    setContractCustomYen(
      String(
        hasCustom
          ? cb!.customMonthlyPriceYen
          : resolveStandardMonthlyYen(normalizedPlan)
      )
    );
    setContractPaymentMethod(cb?.paymentMethod ?? "card");
    setContractBillingCycle(cb?.billingCycle ?? "month_end");
    setContractDiscountKind(cb?.discount?.kind ?? "none");
    setContractDiscountValue(String(cb?.discount?.value ?? 0));
    setContractDiscountDuration(cb?.discount?.durationType ?? "forever");
    setContractDiscountMonths(String(cb?.discount?.durationMonths ?? 6));
    setContractDiscountExpiresAt(cb?.discount?.expiresAt ?? "");
    setContractDiscountReason(cb?.discount?.reason ?? "");
    setContractPartnerId(cb?.partnerContract?.partnerId ?? "");
    setContractWholesaleOverride(
      cb?.partnerContract?.wholesaleOverrideYen !== null &&
        cb?.partnerContract?.wholesaleOverrideYen !== undefined
        ? String(cb.partnerContract.wholesaleOverrideYen)
        : ""
    );
    setContractInvoiceEnabled(Boolean(cb?.partnerContract?.invoiceIssuanceEnabled));
    setContractApplyTiming("immediate");
    setContractNotifiedConfirmed(false);
    setContractMemo("");
    setContractError(null);
  };

  const handleSaveContractChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractModalTenantId) return;
    setSavingContract(true);
    setContractError(null);
    setMsg(null);
    try {
      const res = await fetch(
        `/api/sysadmin/tenants/${contractModalTenantId}/contract`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planCode: contractPlanCode,
            priceMode: contractPriceMode,
            customMonthlyPriceYen:
              contractPriceMode === "custom" ? Number(contractCustomYen) : null,
            paymentMethod: contractPaymentMethod,
            billingCycle: contractBillingCycle,
            applyTiming: contractApplyTiming,
            customerNotifiedConfirmed: contractNotifiedConfirmed,
            memo: contractMemo,
            discount: {
              kind: contractDiscountKind,
              value: Math.max(0, Number(contractDiscountValue) || 0),
              durationType: contractDiscountDuration,
              durationMonths:
                contractDiscountDuration === "months"
                  ? Math.max(1, Math.floor(Number(contractDiscountMonths) || 1))
                  : null,
              startedAt:
                contractDiscountKind !== "none"
                  ? new Date().toISOString()
                  : null,
              expiresAt:
                contractDiscountDuration === "until_date"
                  ? contractDiscountExpiresAt || null
                  : null,
              reason: contractDiscountReason,
            },
            partnerContract: {
              partnerId: contractPartnerId || null,
              wholesaleOverrideYen: contractWholesaleOverride.trim()
                ? Math.max(0, Math.round(Number(contractWholesaleOverride)))
                : null,
              invoiceIssuanceEnabled: contractInvoiceEnabled,
            },
          }),
        }
      );
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        stripeSynced?: boolean;
        stripeNote?: string | null;
      };
      if (!res.ok || !out.ok) {
        setContractError(out.error || "契約変更の保存に失敗しました。");
        return;
      }
      setContractModalTenantId(null);
      setMsg(
        out.stripeSynced
          ? "契約と料金を更新し、Stripe カスタム価格へ同期しました。"
          : `契約と料金を更新しました。${out.stripeNote ? `（${out.stripeNote}）` : ""}`
      );
      await loadOverview();
    } finally {
      setSavingContract(false);
    }
  };

  const handleConfirmBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/sysadmin/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId: billTenantId,
        billingMonth: billMonth,
        amountYen: Number(billAmount),
        status: "PAID",
        note: billNote,
      }),
    });
    if (res.ok) {
      setMsg("法人入金消込を登録しました。");
      await loadOverview();
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/sysadmin/ads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: adTitle,
        sponsorName: adSponsor,
        bannerText: adText,
        targetUrl: adUrl,
      }),
    });
    if (res.ok) {
      setAdTitle("");
      setAdText("");
      setMsg("無料プラン向け広告枠を追加しました。");
      await loadOverview();
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/sysadmin/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: devId,
        label: devLabel,
        isActive: true,
      }),
    });
    if (res.ok) {
      setDevId("");
      setDevLabel("");
      setMsg("承認済み管理端末を追加しました。");
      await loadOverview();
    }
  };

  const handleSysadminLogout = async () => {
    await fetch("/api/sysadmin/auth/logout", { method: "POST" });
    router.push("/sysadmin/login");
    router.refresh();
  };

  const handleFillCurrentBrowserDeviceId = () => {
    if (typeof document === "undefined") return;
    const match = document.cookie
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("fitcad_device_id="));
    if (match) {
      const value = decodeURIComponent(match.slice("fitcad_device_id=".length));
      setDevId(value);
      setMsg("現在ブラウザの端末IDを入力しました。");
    } else {
      setMsg("端末ID Cookie が見つかりません。ページを再読み込みしてお試しください。");
    }
  };

  const editingTenant = editingTenantId ? tenantMap.get(editingTenantId) : null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100">
        <div className="mx-auto max-w-7xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-purple-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <div className="font-bold text-base leading-tight">
                FitCAD システム管理
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="text-right hidden sm:block">
              <div className="font-semibold text-white">
                {sysadminUser.displayName}
              </div>
              <div className="text-slate-400 font-mono">
                {sysadminUser.email}
              </div>
            </div>
            <button
              type="button"
              data-testid="sysadmin-logout-btn"
              onClick={() => void handleSysadminLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 px-3 py-1.5 font-semibold text-slate-100 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ログアウト</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              FitCAD システム管理コンソール
            </h1>
          </div>
          {msg && (
            <div className="rounded-lg bg-purple-50 dark:bg-purple-950 border border-purple-300 dark:border-purple-800 px-3.5 py-2 text-xs font-medium text-purple-800 dark:text-purple-200">
              {msg}
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs font-semibold">
          {(
            [
              ["directory", "テナントとユーザー管理"],
              ["partners", "販売会社一覧"],
              ["inquiries", "問い合わせ管理"],
              ["analytics", "アクセス利用状況"],
              ["api_gateway", "外部API公開制御 / ooicp連携窓口"],
              ["quotas", "利用上限規定値"],
              ["billing", "法人入金消込履歴"],
              ["ads", "無料枠広告管理"],
              ["devices", "承認済み端末管理"],
              ["legal", "特商法表記"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              data-testid={`sysadmin-tab-${key}`}
              onClick={() => setActiveTab(key)}
              className={`rounded-lg px-3.5 py-2 transition inline-flex items-center gap-1.5 ${
                activeTab === key
                  ? "bg-purple-600 text-white"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800"
              }`}
            >
              <span>{label}</span>
              {key === "inquiries" && (inquiriesData?.counts.OPEN ?? 0) > 0 && (
                <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white leading-none">
                  {inquiriesData?.counts.OPEN}
                </span>
              )}
            </button>
          ))}
        </div>

        {!data ? (
          <div className="text-sm text-slate-500">読み込み中...</div>
        ) : (
          <>
            {/* TAB: Partners Management */}
            {activeTab === "partners" && (
              <SysadminPartnersPanel onNotice={(m) => setMsg(m)} />
            )}

            {/* TAB: Access & Usage Analytics + GA4 Config */}
            {activeTab === "analytics" && (
              <SysadminAnalyticsPanel onNotice={(m) => setMsg(m)} />
            )}

            {/* TAB 1: Unified User / Tenant / Membership 4-Category Search */}
            {activeTab === "directory" && (
              <div className="space-y-6">
                {/* Filter & Search Bar */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-600 dark:text-slate-300">
                        プランフィルタ（複数選択可）:
                      </span>
                      {SYSADMIN_PLAN_OPTIONS.map((opt) => {
                        const active = selectedPlans.has(opt.code);
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            data-testid={`sysadmin-filter-${opt.code}`}
                            aria-pressed={active}
                            onClick={() => togglePlanFilter(opt.code)}
                            className={`rounded-full px-3 py-1 font-bold border transition ${
                              active
                                ? "border-purple-600 bg-purple-600 text-white"
                                : "border-slate-300 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 flex-1 justify-end">
                      <div className="relative flex-1 min-w-[240px] max-w-md">
                        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="search"
                          data-testid="sysadmin-directory-search"
                          placeholder="表示名 / メール / 法人名 / 6桁テナント番号で検索"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 py-1.5 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        data-testid="sysadmin-open-create-tenant-btn"
                        onClick={openCreateTenantModal}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 px-3.5 py-1.5 text-xs font-bold text-white whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>新規テナント作成</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Tenant-Centric Accordion Table */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto fitcad-table-scroll">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/70 dark:bg-slate-950/50">
                        <th className="p-3 w-8"></th>
                        <th className="p-3">テナント (6桁番号)</th>
                        <th className="p-3">プラン</th>
                        <th className="p-3">ユーザー数</th>
                        <th className="p-3">利用状況 / 干渉回数</th>
                        <th className="p-3">Stripe状態</th>
                        <th className="p-3 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredTenants.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-6 text-center text-slate-400">
                            条件に一致するテナントはありません。
                          </td>
                        </tr>
                      ) : (
                        filteredTenants.map((tenant) => {
                          const q = searchQuery.trim().toLowerCase();
                          const memberMatchesQuery =
                            q.length > 0 &&
                            (tenant.members || []).some(
                              (m) =>
                                m.displayName.toLowerCase().includes(q) ||
                                m.email.toLowerCase().includes(q)
                            );
                          const isExpanded =
                            expandedTenantIds.has(tenant.id) || memberMatchesQuery;
                          const usedDbMb = Number(
                            (tenant.usedDbBytes / (1024 * 1024)).toFixed(2)
                          );
                          const unifiedPlan = normalizeSysadminPlanCode(
                            tenant.planCode
                          );
                          return (
                            <React.Fragment key={tenant.id}>
                              <tr
                                data-testid={`sysadmin-tenant-row-${tenant.tenantNumber}`}
                                onClick={() => toggleTenantExpanded(tenant.id)}
                                className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition ${
                                  !tenant.isActive
                                    ? "opacity-55 bg-rose-50/30 dark:bg-rose-950/10"
                                    : ""
                                }`}
                              >
                                <td className="p-3 text-slate-400">
                                  {isExpanded ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4" />
                                  )}
                                </td>
                                <td className="p-3">
                                  <div className="font-semibold">
                                    {tenant.name}
                                    {!tenant.isActive && (
                                      <span className="ml-2 rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-xs font-bold">
                                        停止中
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-mono text-slate-500">
                                    #{tenant.tenantNumber} ({tenant.tenantCode})
                                  </div>
                                </td>
                                <td className="p-3 whitespace-nowrap">
                                  <span
                                    title={tenant.planCode}
                                    className={`inline-block rounded-full px-2.5 py-0.5 font-bold ${PLAN_BADGE_STYLES[unifiedPlan]}`}
                                  >
                                    {getSysadminPlanLabel(unifiedPlan)}
                                  </span>
                                </td>
                                <td className="p-3 whitespace-nowrap font-mono">
                                  {tenant.billableSeats} / {tenant.seatLimit} 名
                                </td>
                                <td className="p-3 whitespace-nowrap">
                                  <div>
                                    図面: {tenant.usedDrawingCount} /{" "}
                                    {tenant.effectiveMaxDrawings}
                                  </div>
                                  <div className="text-slate-500">
                                    {usedDbMb} / {tenant.storageLimitMb} MB | 干渉:{" "}
                                    {tenant.clashCheckUsedCount} /{" "}
                                    {tenant.clashCheckMonthlyLimit === null
                                      ? "無制限"
                                      : tenant.clashCheckMonthlyLimit}
                                  </div>
                                </td>
                                <td className="p-3 whitespace-nowrap">
                                  <span className="font-mono font-semibold">
                                    {tenant.stripeStatus}
                                  </span>
                                </td>
                                <td
                                  className="p-3 whitespace-nowrap text-right space-x-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    data-testid={`sysadmin-add-user-btn-${tenant.tenantNumber}`}
                                    onClick={() => openAddUserModal(tenant)}
                                    className="inline-flex items-center gap-1 rounded border border-emerald-300 dark:border-emerald-700 px-2 py-1 font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950"
                                  >
                                    <UserPlus className="h-3 w-3" />
                                    <span>ユーザー追加</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`sysadmin-contract-btn-${tenant.tenantNumber}`}
                                    onClick={() => openContractModal(tenant)}
                                    className="rounded border border-indigo-300 dark:border-indigo-700 px-2.5 py-1 font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950"
                                  >
                                    契約変更
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`sysadmin-edit-tenant-${tenant.tenantNumber}`}
                                    onClick={() => openEditTenantPanel(tenant)}
                                    className="rounded border border-purple-300 dark:border-purple-700 px-2.5 py-1 font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950"
                                  >
                                    上限変更
                                  </button>
                                </td>
                              </tr>
                              {isExpanded && (
                                <tr
                                  data-testid={`sysadmin-tenant-members-${tenant.tenantNumber}`}
                                  className="bg-slate-50/90 dark:bg-slate-950/60"
                                >
                                  <td colSpan={7} className="p-3 pl-10">
                                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto fitcad-table-scroll">
                                      <table className="w-full text-left text-xs border-collapse">
                                        <thead>
                                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-xs">
                                            <th className="px-3 py-2">表示名</th>
                                            <th className="px-3 py-2">Google メール</th>
                                            <th className="px-3 py-2">ロール</th>
                                            <th className="px-3 py-2">状態</th>
                                            <th className="px-3 py-2">最終ログイン</th>
                                            <th className="px-3 py-2 text-right">操作</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                          {(tenant.members || []).length === 0 ? (
                                            <tr>
                                              <td
                                                colSpan={6}
                                                className="px-3 py-3 text-slate-400"
                                              >
                                                所属ユーザーはまだ登録されていません。
                                              </td>
                                            </tr>
                                          ) : (
                                            (tenant.members || []).map((m) => (
                                              <tr
                                                key={m.membershipId}
                                                className={
                                                  m.isSuspended ||
                                                  m.membershipStatus === "REVOKED"
                                                    ? "opacity-60"
                                                    : ""
                                                }
                                              >
                                                <td className="px-3 py-2 font-semibold">
                                                  {m.displayName}
                                                </td>
                                                <td className="px-3 py-2 font-mono text-slate-500">
                                                  {m.email}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap">
                                                  {tenant.tenantType === "PERSONAL"
                                                    ? "本人 (OWNER)"
                                                    : m.role}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap">
                                                  {m.isSuspended ? (
                                                    <span className="rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-xs font-bold">
                                                      停止中
                                                    </span>
                                                  ) : (
                                                    <span className="rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-xs font-bold">
                                                      {m.membershipStatus === "ACTIVE"
                                                        ? "有効"
                                                        : m.membershipStatus === "INVITED"
                                                          ? "招待中"
                                                          : "利用停止"}
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap text-slate-500">
                                                  {m.lastLoginAt
                                                    ? new Date(
                                                        m.lastLoginAt
                                                      ).toLocaleString("ja-JP")
                                                    : "-"}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap text-right space-x-1.5">
                                                  <button
                                                    type="button"
                                                    data-testid={`sysadmin-suspend-user-${m.userId}`}
                                                    onClick={() =>
                                                      void handleToggleSuspendUser(
                                                        m.userId,
                                                        !m.isSuspended
                                                      )
                                                    }
                                                    className={`rounded border px-2 py-1 font-semibold ${
                                                      m.isSuspended
                                                        ? "border-emerald-400 text-emerald-700"
                                                        : "border-rose-300 text-rose-700"
                                                    }`}
                                                  >
                                                    {m.isSuspended ? "再開" : "停止"}
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      void handleImpersonate(m.userId)
                                                    }
                                                    className="rounded bg-slate-800 hover:bg-slate-700 text-white px-2 py-1 font-semibold"
                                                  >
                                                    代理ログイン
                                                  </button>
                                                </td>
                                              </tr>
                                            ))
                                          )}
                                        </tbody>
                                      </table>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 2: External API Public Switch & ooicp Integration Gateway */}
            {activeTab === "api_gateway" && (
              <div className="space-y-6 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-base font-bold flex items-center gap-2">
                      <ShieldAlert className="h-5 w-5 text-purple-600" />
                      <span>外部 API 公開（全体マスタースイッチ）</span>
                    </div>
                    <p className="text-slate-500">
                      OFF（既定）のとき、外部連携窓口への全アクセスを受け付けない設定になります。
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="sysadmin-global-api-toggle"
                    onClick={() =>
                      void handleToggleGlobalExternalApi(
                        !data.systemConfig.externalApiEnabled
                      )
                    }
                    className={`rounded-xl px-5 py-2.5 text-sm font-extrabold transition ${
                      data.systemConfig.externalApiEnabled
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    外部 API 公開:{" "}
                    {data.systemConfig.externalApiEnabled ? "ON（有効）" : "OFF（停止中）"}
                  </button>
                </div>

                {newlyIssuedKey && (
                  <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 p-4 space-y-2">
                    <div className="font-bold text-emerald-900 dark:text-emerald-200">
                      APIキーを発行しました（対象: {newlyIssuedKey.tenantName}）※平文キーはこの画面で一度のみ表示されます。DBにはSHA-256ハッシュのみ保存されています。
                    </div>
                    <div className="flex items-center gap-2">
                      <code
                        data-testid="newly-issued-api-key"
                        className="flex-1 rounded bg-white dark:bg-slate-900 border border-emerald-300 px-3 py-1.5 font-mono text-xs select-all"
                      >
                        {newlyIssuedKey.rawKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(newlyIssuedKey.rawKey);
                          setCopiedKey(true);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-emerald-700 text-white px-3 py-1.5 font-bold"
                      >
                        {copiedKey ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>コピー</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                  <div className="font-bold text-sm">
                    ooicp（大井コーポレートポータル）連携窓口エンドポイント一覧
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2 font-mono text-xs">
                    <div className="rounded bg-slate-50 dark:bg-slate-800 p-2.5">
                      <div className="font-bold text-blue-600">
                        GET /api/external/v1/projects
                      </div>
                      <div className="font-sans text-slate-500 mt-0.5">
                        案件、フォルダ、図面、モデルセット一覧取得
                      </div>
                    </div>
                    <div className="rounded bg-slate-50 dark:bg-slate-800 p-2.5">
                      <div className="font-bold text-blue-600">
                        POST /api/external/v1/share-links
                      </div>
                      <div className="font-sans text-slate-500 mt-0.5">
                        図面と3DモデルのQR共有リンク発行
                      </div>
                    </div>
                    <div className="rounded bg-slate-50 dark:bg-slate-800 p-2.5">
                      <div className="font-bold text-blue-600">
                        GET / POST /api/external/v1/sync
                      </div>
                      <div className="font-sans text-slate-500 mt-0.5">
                        コメントと干渉チェック結果の非同期同期
                      </div>
                    </div>
                  </div>
                </div>

                {/* Per-Tenant API Access Table */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto fitcad-table-scroll">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="p-3">テナント (6桁番号)</th>
                        <th className="p-3">個別APIスイッチ</th>
                        <th className="p-3">APIキー状態</th>
                        <th className="p-3">許可IPホワイトリスト / ooicp識別子</th>
                        <th className="p-3 text-right">キー操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.tenants.map((t) => (
                        <tr key={t.id}>
                          <td className="p-3">
                            <div className="font-bold">{t.name}</div>
                            <div className="font-mono text-slate-500">
                              #{t.tenantNumber} ({t.fourCategoryLabel})
                            </div>
                          </td>
                          <td className="p-3">
                            <button
                              type="button"
                              data-testid={`tenant-api-toggle-${t.tenantNumber}`}
                              onClick={() =>
                                void handlePatchTenant(t.id, {
                                  apiEnabled: !t.apiEnabled,
                                })
                              }
                              className={`rounded-full px-3 py-1 font-bold ${
                                t.apiEnabled
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                              }`}
                            >
                              {t.apiEnabled ? "許可 (ON)" : "無効 (OFF)"}
                            </button>
                          </td>
                          <td className="p-3 font-mono">
                            {t.hasApiKey ? t.apiKeyPrefix || "設定済" : "未発行"}
                          </td>
                          <td className="p-3">
                            <div className="flex flex-wrap gap-1.5 items-center">
                              <input
                                type="text"
                                defaultValue={
                                  t.apiAllowedIps.length > 0
                                    ? t.apiAllowedIps.join(", ")
                                    : "43.244.58.126"
                                }
                                id={`api-ips-${t.id}`}
                                placeholder="43.244.58.126"
                                className="w-44 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 font-mono"
                              />
                              <input
                                type="text"
                                defaultValue={t.ooicpTenantRef}
                                id={`ooicp-ref-${t.id}`}
                                placeholder="ooicp識別子(任意)"
                                className="w-32 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1"
                              />
                              <button
                                type="button"
                                data-testid={`save-api-ips-${t.tenantNumber}`}
                                onClick={() => {
                                  const rawIps =
                                    (
                                      document.getElementById(
                                        `api-ips-${t.id}`
                                      ) as HTMLInputElement
                                    )?.value || "";
                                  const refVal =
                                    (
                                      document.getElementById(
                                        `ooicp-ref-${t.id}`
                                      ) as HTMLInputElement
                                    )?.value || "";
                                  void handlePatchTenant(t.id, {
                                    apiAllowedIps: rawIps
                                      .split(",")
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                    ooicpTenantRef: refVal,
                                  });
                                }}
                                className="rounded bg-slate-800 text-white px-2.5 py-1 font-semibold"
                              >
                                保存
                              </button>
                            </div>
                          </td>
                          <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              data-testid={`issue-api-key-${t.tenantNumber}`}
                              onClick={() =>
                                void handlePatchTenant(
                                  t.id,
                                  { apiKeyAction: "issue", apiEnabled: true },
                                  t.name
                                )
                              }
                              className="inline-flex items-center gap-1 rounded bg-purple-600 hover:bg-purple-700 text-white px-2.5 py-1 font-bold"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>{t.hasApiKey ? "再発行" : "キー発行"}</span>
                            </button>
                            {t.hasApiKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePatchTenant(t.id, {
                                    apiKeyAction: "revoke",
                                    apiEnabled: false,
                                  })
                                }
                                className="rounded border border-rose-300 text-rose-700 px-2 py-1 font-semibold"
                              >
                                無効化
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 3: Quotas */}
            {activeTab === "quotas" && (() => {
              const planDefaultsMap =
                data.systemConfig.planDefaults ?? DEFAULT_UNIFIED_PLAN_QUOTAS;
              const updatePlanDefaultField = (
                code: UnifiedPlanCode,
                field: "maxDrawings" | "maxDbMb" | "maxUsers",
                value: number
              ) => {
                setData({
                  ...data,
                  systemConfig: {
                    ...data.systemConfig,
                    planDefaults: {
                      ...planDefaultsMap,
                      [code]: {
                        ...planDefaultsMap[code],
                        [field]: Math.max(1, value || 1),
                      },
                    },
                  },
                });
              };
              return (
              <div className="space-y-6 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <div className="font-bold text-sm">
                    第1層：システム全体デフォルト上限
                  </div>
                  <div className="overflow-x-auto fitcad-table-scroll">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2 pr-3 w-40">プラン</th>
                          <th className="py-2 px-3">最大図面枚数</th>
                          <th className="py-2 px-3">容量(MB)</th>
                          <th className="py-2 pl-3">最大ユーザー数</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {SYSADMIN_PLAN_OPTIONS.map((opt) => {
                          const row =
                            planDefaultsMap[opt.code] ??
                            DEFAULT_UNIFIED_PLAN_QUOTAS[opt.code];
                          return (
                            <tr key={opt.code}>
                              <td className="py-2.5 pr-3">
                                <div className="font-bold leading-tight">{opt.label}</div>
                                <div className="text-xs text-slate-500">{opt.kana}</div>
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="number"
                                  min={1}
                                  data-testid={`quota-default-drawings-${opt.code}`}
                                  value={row.maxDrawings}
                                  onChange={(e) =>
                                    updatePlanDefaultField(
                                      opt.code,
                                      "maxDrawings",
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-full max-w-[160px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="number"
                                  min={1}
                                  data-testid={`quota-default-mb-${opt.code}`}
                                  value={row.maxDbMb}
                                  onChange={(e) =>
                                    updatePlanDefaultField(
                                      opt.code,
                                      "maxDbMb",
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-full max-w-[160px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                                />
                              </td>
                              <td className="py-2.5 pl-3">
                                <input
                                  type="number"
                                  min={1}
                                  data-testid={`quota-default-users-${opt.code}`}
                                  value={row.maxUsers}
                                  onChange={(e) =>
                                    updatePlanDefaultField(
                                      opt.code,
                                      "maxUsers",
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-full max-w-[160px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <button
                    type="button"
                    data-testid="sysadmin-save-system-defaults-btn"
                    onClick={handleSaveSystemDefaults}
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 font-bold"
                  >
                    デフォルト値を保存
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="font-bold text-sm">
                    第2層：プラン種別ごとの一括上書き
                  </div>
                  <div className="grid sm:grid-cols-4 gap-3 items-end">
                    <select
                      data-testid="sysadmin-bulk-plan-select"
                      value={bulkPlan}
                      onChange={(e) =>
                        setBulkPlan(e.target.value as UnifiedPlanCode)
                      }
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    >
                      {SYSADMIN_PLAN_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      placeholder="図面枚数上限 (空欄で解除)"
                      value={bulkDrawings}
                      onChange={(e) => setBulkDrawings(e.target.value)}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                    <input
                      type="number"
                      placeholder="容量上限MB (空欄で解除)"
                      value={bulkDbMb}
                      onChange={(e) => setBulkDbMb(e.target.value)}
                      className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      data-testid="sysadmin-bulk-apply-btn"
                      onClick={handleBulkPlanOverride}
                      className="rounded-lg bg-slate-800 text-white px-4 py-2 font-bold"
                    >
                      一括適用
                    </button>
                  </div>
                </div>
              </div>
              );
            })()}

            {/* TAB 4: Manual Corporate Billing Records */}
            {activeTab === "billing" && (
              <div className="space-y-6 text-xs">
                <form
                  onSubmit={handleConfirmBilling}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-5 gap-3 items-end"
                >
                  <div>
                    <label className="block mb-1">対象テナント</label>
                    <select
                      value={billTenantId}
                      onChange={(e) => setBillTenantId(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    >
                      {data.tenants.map((t) => (
                        <option key={t.id} value={t.id}>
                          [{t.tenantCode}] {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block mb-1">対象年月</label>
                    <input
                      type="text"
                      value={billMonth}
                      onChange={(e) => setBillMonth(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1">消込金額(円)</label>
                    <input
                      type="number"
                      value={billAmount}
                      onChange={(e) => setBillAmount(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1">備考</label>
                    <input
                      type="text"
                      value={billNote}
                      onChange={(e) => setBillNote(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-2 font-bold text-white"
                  >
                    入金消込を確定
                  </button>
                </form>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2">対象年月</th>
                        <th className="py-2">8桁コード / テナント名</th>
                        <th className="py-2">課金ID数</th>
                        <th className="py-2">金額</th>
                        <th className="py-2">状態</th>
                        <th className="py-2">メモ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.billingRecords.map((b) => (
                        <tr key={b.id}>
                          <td className="py-2 font-mono">{b.billingMonth}</td>
                          <td className="py-2">
                            [{b.tenantCode}] {b.tenantName}
                          </td>
                          <td className="py-2">{b.billableSeats} ID</td>
                          <td className="py-2">¥{b.amountYen.toLocaleString()}</td>
                          <td className="py-2 font-bold text-emerald-600">
                            {b.status}
                          </td>
                          <td className="py-2 text-slate-500">{b.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 5: Ads */}
            {activeTab === "ads" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateAd}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-5 gap-3 items-end text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="広告タイトル"
                    value={adTitle}
                    onChange={(e) => setAdTitle(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="スポンサー名"
                    value={adSponsor}
                    onChange={(e) => setAdSponsor(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="バナー告知文"
                    value={adText}
                    onChange={(e) => setAdText(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="リンク先URL"
                    value={adUrl}
                    onChange={(e) => setAdUrl(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 px-4 py-2 font-bold text-white"
                  >
                    広告枠を追加
                  </button>
                </form>

                <div className="grid sm:grid-cols-2 gap-4">
                  {data.ads.map((ad) => (
                    <div
                      key={ad.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm">{ad.title}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch("/api/sysadmin/ads", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                id: ad.id,
                                isActive: !ad.isActive,
                              }),
                            });
                            await loadOverview();
                          }}
                          className={`rounded px-2 py-0.5 font-semibold ${
                            ad.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {ad.isActive ? "配信中" : "停止"}
                        </button>
                      </div>
                      <div className="text-slate-500">
                        提供: {ad.sponsorName} | 配置: {ad.placement}
                      </div>
                      <div>{ad.bannerText}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 6: Approved Devices */}
            {activeTab === "devices" && (
              <div className="space-y-6">
                <form
                  onSubmit={handleRegisterDevice}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid sm:grid-cols-4 gap-3 items-end text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="承認端末識別ID (UUID等)"
                    value={devId}
                    onChange={(e) => setDevId(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="端末ラベル (例: 現場巡回ノートPC)"
                    value={devLabel}
                    onChange={(e) => setDevLabel(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={handleFillCurrentBrowserDeviceId}
                    className="rounded-lg border border-purple-300 dark:border-purple-700 bg-purple-50 dark:bg-purple-950/40 hover:bg-purple-100 px-3 py-2 font-semibold text-purple-700 dark:text-purple-200"
                  >
                    現在ブラウザの端末IDを入力
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 px-4 py-2 font-bold text-white"
                  >
                    承認端末を登録
                  </button>
                </form>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2">端末ID</th>
                        <th className="py-2">ラベル</th>
                        <th className="py-2">承認者</th>
                        <th className="py-2">ステータス</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {data.devices.map((d) => (
                        <tr key={d.id}>
                          <td className="py-2 font-mono">{d.deviceId}</td>
                          <td className="py-2">{d.label}</td>
                          <td className="py-2">{d.approvedBy}</td>
                          <td className="py-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await fetch("/api/sysadmin/devices", {
                                  method: "POST",
                                  headers: {
                                    "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    deviceId: d.deviceId,
                                    isActive: !d.isActive,
                                  }),
                                });
                                await loadOverview();
                              }}
                              className={`rounded px-2 py-0.5 font-bold ${
                                d.isActive
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-red-100 text-red-800"
                              }`}
                            >
                              {d.isActive ? "承認有効" : "無効化済"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 7: Legal Notice Editor (/legal) */}
            {activeTab === "legal" && (
              <form
                onSubmit={handleSaveLegalNotice}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h2 className="text-base font-bold">
                      特定商取引法に基づく表記
                    </h2>
                  </div>
                  <a
                    href="/legal"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>公開ページを確認</span>
                  </a>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1 font-semibold">販売事業者名</label>
                    <input
                      type="text"
                      required
                      data-testid="legal-input-sellerName"
                      value={legalForm.sellerName}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, sellerName: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">運営統括責任者</label>
                    <input
                      type="text"
                      required
                      value={legalForm.representativeName}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          representativeName: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">郵便番号</label>
                    <input
                      type="text"
                      required
                      value={legalForm.postalCode}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, postalCode: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">最終更新日</label>
                    <input
                      type="text"
                      required
                      value={legalForm.effectiveDate}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          effectiveDate: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">所在地</label>
                    <input
                      type="text"
                      required
                      value={legalForm.address}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, address: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">電話番号</label>
                    <input
                      type="text"
                      required
                      value={legalForm.contactPhone}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          contactPhone: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">メールアドレス</label>
                    <input
                      type="email"
                      required
                      value={legalForm.contactEmail}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          contactEmail: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">サービス名</label>
                    <input
                      type="text"
                      required
                      value={legalForm.serviceName}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, serviceName: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-semibold">販売URL</label>
                    <input
                      type="text"
                      required
                      value={legalForm.publicUrl}
                      onChange={(e) =>
                        setLegalForm({ ...legalForm, publicUrl: e.target.value })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">受付時間</label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.businessHours}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          businessHours: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">
                      商品代金以外の必要料金
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.additionalFees}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          additionalFees: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">支払方法</label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.paymentMethods}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          paymentMethods: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">支払時期</label>
                    <textarea
                      rows={3}
                      required
                      value={legalForm.paymentTiming}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          paymentTiming: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">
                      役務または商品の引渡時期
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.deliveryTiming}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          deliveryTiming: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">
                      解約および返品と返金に関する条件
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={legalForm.cancellationPolicy}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          cancellationPolicy: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">サポート体制</label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.supportPolicy}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          supportPolicy: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">動作環境</label>
                    <textarea
                      rows={2}
                      required
                      value={legalForm.operatingEnvironment}
                      onChange={(e) =>
                        setLegalForm({
                          ...legalForm,
                          operatingEnvironment: e.target.value,
                        })
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={savingLegal}
                    data-testid="sysadmin-save-legal-btn"
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-5 py-2 font-bold text-white"
                  >
                    {savingLegal ? "保存中..." : "特商法表記を保存"}
                  </button>
                </div>
              </form>
            )}

            {/* TAB: Inquiries Management (受信, 履歴, 返信) */}
            {activeTab === "inquiries" && (
              <div data-testid="sysadmin-inquiries-panel" className="space-y-4 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Mail className="h-4 w-4 text-purple-600" />
                      <span className="font-bold text-sm">お問い合わせ管理</span>
                      {inquiriesData?.mailerStatus && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            inquiriesData.mailerStatus.configured
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          }`}
                        >
                          {inquiriesData.mailerStatus.label}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadInquiries()}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      最新に更新
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ["ALL", `すべて (${inquiriesData?.counts.ALL ?? 0})`],
                          ["OPEN", `未対応 (${inquiriesData?.counts.OPEN ?? 0})`],
                          ["IN_PROGRESS", `対応中 (${inquiriesData?.counts.IN_PROGRESS ?? 0})`],
                          ["CLOSED", `完了 (${inquiriesData?.counts.CLOSED ?? 0})`],
                        ] as const
                      ).map(([code, label]) => (
                        <button
                          key={code}
                          type="button"
                          data-testid={`inquiry-filter-${code}`}
                          onClick={() => setInquiryStatusFilter(code)}
                          className={`rounded-full px-3 py-1 font-bold border transition ${
                            inquiryStatusFilter === code
                              ? "border-purple-600 bg-purple-600 text-white"
                              : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={inquirySearch}
                        onChange={(e) => setInquirySearch(e.target.value)}
                        placeholder="メールや件名で検索"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5"
                      />
                    </div>
                  </div>

                  {/* Forwarding & Thread Defaults Bar */}
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <label className="block mb-1 font-semibold text-slate-600 dark:text-slate-300">
                        転送先メールアドレス（DBデータ保持）
                      </label>
                      <input
                        type="email"
                        data-testid="inquiry-forward-email-input"
                        value={forwardEmailDraft}
                        onChange={(e) => setForwardEmailDraft(e.target.value)}
                        placeholder="ops@example.com"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                      />
                    </div>
                    <label className="inline-flex items-center gap-1.5 pb-1.5 cursor-pointer font-semibold">
                      <input
                        type="checkbox"
                        checked={autoForwardDraft}
                        onChange={(e) => setAutoForwardDraft(e.target.checked)}
                      />
                      <span>新規受信時に自動転送</span>
                    </label>
                    <div className="w-28">
                      <label className="block mb-1 font-semibold text-slate-600 dark:text-slate-300">
                        スレッド期限（日）
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={defaultExpiryDraft}
                        onChange={(e) => setDefaultExpiryDraft(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={updatingInquiryStatus}
                      data-testid="inquiry-save-forward-config-btn"
                      onClick={() => void handleSaveForwardConfig()}
                      className="rounded-lg bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 text-white px-3.5 py-1.5 font-bold"
                    >
                      転送設定を保存
                    </button>
                  </div>
                </div>

                <div className="grid lg:grid-cols-12 gap-4 items-start">
                  {/* Left list */}
                  <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                    {!inquiriesData || inquiriesData.inquiries.length === 0 ? (
                      <div className="p-6 text-center text-slate-500">
                        該当するお問い合わせはありません
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[640px] overflow-y-auto fitcad-table-scroll">
                        {inquiriesData.inquiries.map((inq) => {
                          const isSelected = inq.id === selectedInquiryId;
                          return (
                            <button
                              key={inq.id}
                              type="button"
                              data-testid={`inquiry-row-${inq.id}`}
                              onClick={() => handleSelectInquiry(inq)}
                              className={`w-full text-left p-3.5 space-y-1.5 transition ${
                                isSelected
                                  ? "bg-purple-50 dark:bg-purple-950/40"
                                  : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                                    INQUIRY_STATUS_BADGE_CLASSES[inq.status]
                                  }`}
                                >
                                  {INQUIRY_STATUS_LABELS[inq.status]}
                                </span>
                                <span className="text-xs text-slate-500 font-mono">
                                  {new Date(inq.createdAt).toLocaleString("ja-JP", {
                                    timeZone: "Asia/Tokyo",
                                  })}
                                </span>
                              </div>
                              <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                                {inq.subject}
                              </div>
                              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                                <span className="truncate font-mono">{inq.email}</span>
                                <span className="shrink-0">
                                  {getInquiryCategoryLabel(inq.category)}
                                </span>
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                                {[inq.companyName, inq.name].filter(Boolean).join(" / ") ||
                                  "名前未入力"}
                                {inq.replies.length > 0 && (
                                  <span className="ml-2 text-purple-600 dark:text-purple-300 font-bold">
                                    返信 {inq.replies.length}件
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right detail & reply */}
                  <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
                    {!selectedInquiry ? (
                      <div className="py-16 text-center text-slate-500">
                        左の一覧からお問い合わせを選択すると詳細と返信画面が表示されます
                      </div>
                    ) : (
                      <>
                        <div className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-4">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                                {selectedInquiry.subject}
                              </h3>
                              <div className="text-xs text-slate-500 space-x-2">
                                <span className="font-mono text-slate-700 dark:text-slate-300">
                                  {selectedInquiry.email}
                                </span>
                                <span>
                                  {getInquiryCategoryLabel(selectedInquiry.category)}
                                </span>
                                <span>
                                  {new Date(selectedInquiry.createdAt).toLocaleString("ja-JP", {
                                    timeZone: "Asia/Tokyo",
                                  })}
                                </span>
                              </div>
                              {(selectedInquiry.companyName || selectedInquiry.name) && (
                                <div className="text-xs text-slate-600 dark:text-slate-300">
                                  {[selectedInquiry.companyName, selectedInquiry.name]
                                    .filter(Boolean)
                                    .join(" / ")}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              {(["OPEN", "IN_PROGRESS", "CLOSED"] as const).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={updatingInquiryStatus || selectedInquiry.status === st}
                                  onClick={() =>
                                    void handleUpdateInquiryStatus(selectedInquiry.id, st)
                                  }
                                  className={`rounded-md px-2.5 py-1 text-xs font-bold border transition disabled:cursor-default ${
                                    selectedInquiry.status === st
                                      ? "border-purple-600 bg-purple-600 text-white"
                                      : "border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  }`}
                                >
                                  {INQUIRY_STATUS_LABELS[st]}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 whitespace-pre-wrap text-slate-800 dark:text-slate-200 leading-relaxed">
                            {selectedInquiry.body}
                          </div>

                          {/* Thread URL + Internal Memo + Manual Forward */}
                          <div className="grid sm:grid-cols-2 gap-3 pt-2">
                            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2">
                              <div className="font-bold text-slate-700 dark:text-slate-200">
                                顧客向け専用スレッドURL（ログイン不要）
                              </div>
                              {selectedInquiry.threadUrl ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    readOnly
                                    value={selectedInquiry.threadUrl}
                                    className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-xs"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard.writeText(
                                        selectedInquiry.threadUrl || ""
                                      );
                                      setCopiedThreadUrl(true);
                                      setTimeout(() => setCopiedThreadUrl(false), 1800);
                                    }}
                                    className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 font-semibold shrink-0"
                                  >
                                    {copiedThreadUrl ? "済" : "コピー"}
                                  </button>
                                </div>
                              ) : (
                                <div className="text-slate-500">未発行</div>
                              )}
                              {selectedInquiry.threadExpiresAt && (
                                <div className="text-xs text-slate-500">
                                  期限:{" "}
                                  {new Date(selectedInquiry.threadExpiresAt).toLocaleDateString(
                                    "ja-JP",
                                    { timeZone: "Asia/Tokyo" }
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2">
                              <div className="font-bold text-slate-700 dark:text-slate-200">
                                指定アドレスへの手動転送（データ保持）
                              </div>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="email"
                                  value={manualForwardTo}
                                  onChange={(e) => setManualForwardTo(e.target.value)}
                                  placeholder={forwardEmailDraft || "既定転送先を使用"}
                                  className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={updatingInquiryStatus}
                                  data-testid="inquiry-manual-forward-btn"
                                  onClick={() => void handleManualForward(selectedInquiry.id)}
                                  className="rounded bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 font-bold shrink-0"
                                >
                                  転送
                                </button>
                              </div>
                              {selectedInquiry.forwardLogs && selectedInquiry.forwardLogs.length > 0 && (
                                <div className="space-y-1 max-h-20 overflow-y-auto">
                                  {selectedInquiry.forwardLogs.slice(0, 5).map((fl) => (
                                    <div key={fl.id} className="text-xs text-slate-500 flex justify-between gap-2">
                                      <span className="truncate font-mono">{fl.targetEmail || "-"}</span>
                                      <span className="shrink-0 font-bold">
                                        {fl.status === "SENT"
                                          ? "成功"
                                          : fl.status === "SKIPPED_LOOP"
                                            ? "ループ抑止"
                                            : fl.status === "FAILED"
                                              ? "失敗"
                                              : "記録のみ"}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-2">
                            <label className="block font-bold text-slate-700 dark:text-slate-300">
                              内部メモ（顧客には非公開）
                            </label>
                            <div className="flex gap-2">
                              <textarea
                                rows={2}
                                value={internalMemoDraft}
                                onChange={(e) => setInternalMemoDraft(e.target.value)}
                                placeholder="調査状況や社内申し送り事項"
                                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                              />
                              <button
                                type="button"
                                disabled={updatingInquiryStatus}
                                data-testid="inquiry-save-memo-btn"
                                onClick={() => void handleSaveInquiryMemo(selectedInquiry.id)}
                                className="self-end rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                メモ保存
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Reply history thread */}
                        <div className="space-y-2.5">
                          <h4 className="font-bold text-slate-700 dark:text-slate-300">
                            対応履歴 ({selectedInquiry.replies.length}件)
                          </h4>
                          {selectedInquiry.replies.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              まだ返信履歴はありません
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {selectedInquiry.replies.map((rep) => (
                                <div
                                  key={rep.id}
                                  className="rounded-lg border border-purple-200 dark:border-purple-900 bg-purple-50/50 dark:bg-purple-950/25 p-3 space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                    <span className="font-bold text-purple-800 dark:text-purple-300">
                                      {rep.subject}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`rounded px-1.5 py-0.5 font-bold ${
                                          rep.deliveryStatus === "CUSTOMER_POST"
                                            ? "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300"
                                            : rep.deliveryStatus === "SENT"
                                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                              : rep.deliveryStatus === "FAILED"
                                                ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                                                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                                        }`}
                                      >
                                        {rep.deliveryStatus === "CUSTOMER_POST"
                                          ? "お客様からの追加連絡"
                                          : rep.deliveryStatus === "SENT"
                                            ? "通知メール送信済"
                                            : rep.deliveryStatus === "FAILED"
                                              ? "送信失敗"
                                              : "履歴保存のみ"}
                                      </span>
                                      <span className="font-mono">
                                        {new Date(rep.sentAt).toLocaleString("ja-JP", {
                                          timeZone: "Asia/Tokyo",
                                        })}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="whitespace-pre-wrap text-slate-800 dark:text-slate-200 leading-relaxed">
                                    {rep.body}
                                  </div>
                                  {rep.errorMessage && (
                                    <div className="text-xs text-rose-600 dark:text-rose-400">
                                      エラー: {rep.errorMessage}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Reply form */}
                        <form
                          onSubmit={(e) => void handleSendInquiryReply(e)}
                          data-testid="sysadmin-inquiry-reply-form"
                          className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4"
                        >
                          <div className="space-y-1">
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              返信を作成（通知宛先: {selectedInquiry.email}）
                            </div>
                            <div className="text-xs text-slate-500">
                              顧客メールには「返信を記載しました」通知と専用スレッドURLのみ送信され、回答本文と担当者アドレスは含まれません。
                            </div>
                          </div>
                          <input
                            type="text"
                            required
                            value={replySubject}
                            onChange={(e) => setReplySubject(e.target.value)}
                            placeholder="件名"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5"
                          />
                          <textarea
                            required
                            rows={5}
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            placeholder="返信本文を入力してください"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 leading-relaxed"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-3">
                              <label className="inline-flex items-center gap-2 text-xs">
                                <span className="text-slate-500">送信後ステータス</span>
                                <select
                                  value={replyNextStatus}
                                  onChange={(e) =>
                                    setReplyNextStatus(e.target.value as InquiryStatusValue)
                                  }
                                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                                >
                                  <option value="IN_PROGRESS">対応中</option>
                                  <option value="CLOSED">完了</option>
                                  <option value="OPEN">未対応</option>
                                </select>
                              </label>
                              <label className="inline-flex items-center gap-1.5 text-xs">
                                <span className="text-slate-500">URL期限（日）</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={365}
                                  value={replyExpiryDays}
                                  onChange={(e) => setReplyExpiryDays(e.target.value)}
                                  className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                                />
                              </label>
                            </div>
                            <button
                              type="submit"
                              disabled={sendingReply}
                              data-testid="sysadmin-inquiry-send-reply-btn"
                              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-4 py-2 font-bold text-white"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>{sendingReply ? "送信中..." : "返信を送信"}</span>
                            </button>
                          </div>
                        </form>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Quota Override Modal */}
      {editingTenant && data && (() => {
        const planDefaultsMap =
          data.systemConfig.planDefaults ?? DEFAULT_UNIFIED_PLAN_QUOTAS;
        const selectedDefaults =
          planDefaultsMap[editingPlanCode] ??
          DEFAULT_UNIFIED_PLAN_QUOTAS.CORP_FREE;
        const clashDefaultLabel =
          selectedDefaults.clashCheckMonthlyLimit === null
            ? "無制限"
            : String(selectedDefaults.clashCheckMonthlyLimit);
        return (
          <div
            data-testid="sysadmin-quota-modal"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sysadmin-quota-modal-title"
            onClick={() => {
              if (!savingQuota) setEditingTenantId(null);
            }}
          >
            <div
              className="w-full max-w-lg max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2
                  id="sysadmin-quota-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  上限設定：{editingTenant.name}（#{editingTenant.tenantNumber}）
                </h2>
                <button
                  type="button"
                  aria-label="閉じる"
                  disabled={savingQuota}
                  onClick={() => setEditingTenantId(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block mb-1 font-semibold">プラン</label>
                  <select
                    value={editingPlanCode}
                    onChange={(e) =>
                      setEditingPlanCode(e.target.value as UnifiedPlanCode)
                    }
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  >
                    {SYSADMIN_PLAN_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}（{opt.kana}）
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-semibold">
                    最大ユーザー数（既定: {selectedDefaults.maxUsers}）
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={editingSeatLimit}
                    onChange={(e) => setEditingSeatLimit(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">
                    図面枚数上限（空欄で既定: {selectedDefaults.maxDrawings}）
                  </label>
                  <input
                    type="number"
                    min={1}
                    placeholder={String(selectedDefaults.maxDrawings)}
                    value={editingDrwLimit}
                    onChange={(e) => setEditingDrwLimit(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">
                    容量上限MB（空欄で既定: {selectedDefaults.maxDbMb}）
                  </label>
                  <input
                    type="number"
                    min={1}
                    placeholder={String(selectedDefaults.maxDbMb)}
                    value={editingMbLimit}
                    onChange={(e) => setEditingMbLimit(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">
                    月間干渉回数（空欄で無制限 / 既定: {clashDefaultLabel}）
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder="空欄で無制限"
                    value={editingClashLimit}
                    onChange={(e) => setEditingClashLimit(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-bold text-indigo-700 dark:text-indigo-300">
                    5プラン権限およびファイル枠制御（2Dと3D合算）
                  </div>
                  <div className="grid sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block mb-1 font-semibold">新プラン</label>
                      <select
                        value={editingCanonicalPlan}
                        onChange={(e) => {
                          const next = e.target.value as CanonicalPlanId;
                          setEditingCanonicalPlan(next);
                          setEditingEditorSeats(
                            String(CANONICAL_PLAN_SPECS[next].initialEditorSeats)
                          );
                        }}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      >
                        {CANONICAL_PLAN_IDS.map((pid) => (
                          <option key={pid} value={pid}>
                            {CANONICAL_PLAN_SPECS[pid].label}（
                            {CANONICAL_PLAN_SPECS[pid].kana}）
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">
                        編集シート数
                      </label>
                      <input
                        type="number"
                        min={1}
                        disabled={
                          CANONICAL_PLAN_SPECS[editingCanonicalPlan]
                            .fixedEditorSeats
                        }
                        value={editingEditorSeats}
                        onChange={(e) => setEditingEditorSeats(e.target.value)}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">
                        閲覧シート数
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingViewerSeats}
                        onChange={(e) => setEditingViewerSeats(e.target.value)}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">
                        追加ファイル枠
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingExtraQuotaUnits}
                        onChange={(e) =>
                          setEditingExtraQuotaUnits(e.target.value)
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 pt-1 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingUnlimitedOverride}
                      onChange={(e) =>
                        setEditingUnlimitedOverride(e.target.checked)
                      }
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    <span>
                      自社利用の無制限オーバーライド（上限および機能制限を免除）
                    </span>
                  </label>
                  <div className="text-xs text-slate-500">
                    計算上のファイル合計上限:{" "}
                    {editingUnlimitedOverride
                      ? "無制限"
                      : `${(
                          ((CANONICAL_PLAN_SPECS[editingCanonicalPlan]
                            .fixedEditorSeats
                            ? 1
                            : Math.max(1, Number(editingEditorSeats) || 1)) +
                            Math.max(0, Number(editingExtraQuotaUnits) || 0)) *
                          CANONICAL_PLAN_SPECS[editingCanonicalPlan]
                            .perEditorFileLimit
                        ).toLocaleString()}件`}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={savingQuota}
                  onClick={() => {
                    void (async () => {
                      setSavingQuota(true);
                      try {
                        await handlePatchTenant(editingTenant.id, {
                          isActive: !editingTenant.isActive,
                        });
                      } finally {
                        setSavingQuota(false);
                      }
                    })();
                  }}
                  className={`rounded-lg px-3 py-2 font-bold ${
                    editingTenant.isActive
                      ? "bg-rose-100 text-rose-800 hover:bg-rose-200"
                      : "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                  }`}
                >
                  {editingTenant.isActive
                    ? "テナント全体を一時停止"
                    : "テナントを再開"}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingQuota}
                    onClick={() => setEditingTenantId(null)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    data-testid="sysadmin-save-tenant-override-btn"
                    disabled={savingQuota}
                    onClick={() => {
                      void (async () => {
                        setSavingQuota(true);
                        try {
                          const seatVal = Number(editingSeatLimit);
                          const drwRaw = editingDrwLimit.trim();
                          const mbRaw = editingMbLimit.trim();
                          const clashRaw = editingClashLimit.trim();
                          const ok = await handlePatchTenant(editingTenant.id, {
                            planCode: editingPlanCode,
                            seatLimit: seatVal > 0 ? seatVal : selectedDefaults.maxUsers,
                            quotaMaxDrawings: drwRaw ? Number(drwRaw) : null,
                            storageLimitMb: mbRaw
                              ? Number(mbRaw)
                              : selectedDefaults.maxDbMb,
                            quotaMaxDbMb: mbRaw ? Number(mbRaw) : null,
                            clashCheckMonthlyLimit:
                              clashRaw === "" ? null : Number(clashRaw),
                            planControl: {
                              plan: editingCanonicalPlan,
                              editorSeats: Math.max(
                                1,
                                Number(editingEditorSeats) || 1
                              ),
                              viewerSeats: Math.max(
                                0,
                                Number(editingViewerSeats) || 0
                              ),
                              extraQuotaUnits: Math.max(
                                0,
                                Number(editingExtraQuotaUnits) || 0
                              ),
                              isUnlimitedOverride: editingUnlimitedOverride,
                            },
                          });
                          if (ok) {
                            setEditingTenantId(null);
                          }
                        } finally {
                          setSavingQuota(false);
                        }
                      })();
                    }}
                    className="rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-40 px-4 py-2 font-bold text-white"
                  >
                    {savingQuota ? "保存中..." : "上書き設定を保存"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Create Tenant Modal */}
      {showCreateTenantModal && (
        <div
          data-testid="sysadmin-create-tenant-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sysadmin-create-tenant-modal-title"
          onClick={() => {
            if (!creatingTenant) setShowCreateTenantModal(false);
          }}
        >
          <div
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="sysadmin-create-tenant-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                新規テナント作成
              </h2>
              <button
                type="button"
                aria-label="閉じる"
                disabled={creatingTenant}
                onClick={() => setShowCreateTenantModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createTenantError && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/60 dark:border-rose-800 px-3 py-2 text-rose-700 dark:text-rose-300 font-medium">
                {createTenantError}
              </div>
            )}

            <form
              onSubmit={(e) => void handleIssueTenant(e)}
              className="space-y-3"
            >
              <div>
                <label className="block mb-1 font-semibold">新規テナント名</label>
                <input
                  type="text"
                  required
                  placeholder="例: 大井建設株式会社"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-semibold">
                  初期管理者 Google メール
                </label>
                <input
                  type="email"
                  required
                  placeholder="google-account@gmail.com"
                  title="Googleログインに使用するアカウントのメールアドレスを入力してください"
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block mb-1 font-semibold">初期管理者名</label>
                <input
                  type="text"
                  required
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block mb-1 font-semibold">初期プラン</label>
                  <select
                    data-testid="sysadmin-new-plan-select"
                    value={newPlanCode}
                    onChange={(e) => setNewPlanCode(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  >
                    {SYSADMIN_PLAN_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 font-semibold">最大ユーザー数</label>
                  <input
                    type="number"
                    min={1}
                    data-testid="sysadmin-new-max-users-input"
                    value={newMaxUsers}
                    onChange={(e) =>
                      setNewMaxUsers(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={creatingTenant}
                  onClick={() => setShowCreateTenantModal(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  data-testid="sysadmin-issue-tenant-btn"
                  disabled={creatingTenant}
                  className="rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-40 px-5 py-2 font-bold text-white"
                >
                  {creatingTenant ? "作成中..." : "テナント新規発行"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add User Modal */}
      {addUserModalTenantId && data && (() => {
        const target = data.tenants.find((t) => t.id === addUserModalTenantId);
        if (!target) return null;
        const isOverLimit = target.billableSeats >= target.seatLimit;
        return (
          <div
            data-testid="sysadmin-add-user-modal"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sysadmin-add-user-modal-title"
            onClick={() => {
              if (!addingUser) setAddUserModalTenantId(null);
            }}
          >
            <div
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2
                    id="sysadmin-add-user-modal-title"
                    className="text-base font-bold text-slate-900 dark:text-slate-100"
                  >
                    ユーザー追加
                  </h2>
                  <p className="text-slate-500 mt-0.5">
                    対象テナント: {target.name}（#{target.tenantNumber} / {target.billableSeats} / {target.seatLimit} 名）
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="閉じる"
                  disabled={addingUser}
                  onClick={() => setAddUserModalTenantId(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {addUserError && (
                <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/60 dark:border-rose-800 px-3 py-2 text-rose-700 dark:text-rose-300 font-medium">
                  {addUserError}
                </div>
              )}

              <form
                onSubmit={(e) => void handleAddUserToTenant(e)}
                className="space-y-3"
              >
                <div>
                  <label className="block mb-1 font-semibold">表示名（必須）</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    data-testid="sysadmin-add-user-name-input"
                    value={addUserName}
                    onChange={(e) => setAddUserName(e.target.value)}
                    placeholder="例: 施工太郎"
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">
                    Google メールアドレス（必須）
                  </label>
                  <input
                    type="email"
                    required
                    data-testid="sysadmin-add-user-email-input"
                    value={addUserEmail}
                    onChange={(e) => setAddUserEmail(e.target.value)}
                    placeholder="user@gmail.com"
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block mb-1 font-semibold">ロール</label>
                  <select
                    data-testid="sysadmin-add-user-role-select"
                    value={addUserRole}
                    onChange={(e) =>
                      setAddUserRole(
                        e.target.value as "OWNER" | "ADMIN" | "MEMBER"
                      )
                    }
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                  >
                    <option value="OWNER">OWNER（オーナー）</option>
                    <option value="ADMIN">ADMIN（管理者）</option>
                    <option value="MEMBER">MEMBER（メンバー）</option>
                  </select>
                </div>

                {isOverLimit && (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-400 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="sysadmin-add-user-overlimit-checkbox"
                      checked={addUserAllowOverLimit}
                      onChange={(e) => setAddUserAllowOverLimit(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="font-bold text-amber-900 dark:text-amber-200">
                      最大ユーザー数上限（{target.seatLimit}名）に達しています。上限超過を確認の上で追加する
                    </span>
                  </label>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={addingUser}
                    onClick={() => setAddUserModalTenantId(null)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    キャンセル
                  </button>
                  <button
                    type="submit"
                    data-testid="sysadmin-add-user-submit-btn"
                    disabled={addingUser || (isOverLimit && !addUserAllowOverLimit)}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed px-5 py-2 font-bold text-white"
                  >
                    {addingUser ? "追加中..." : "ユーザーを追加"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {contractModalTenantId && data && (() => {
        const target = data.tenants.find((t) => t.id === contractModalTenantId);
        if (!target) return null;
        const beforePlanCode = normalizeSysadminPlanCode(target.planCode);
        const beforePayment: ContractPaymentMethod =
          target.contractBilling?.paymentMethod ?? "card";
        const beforeCycle: ContractBillingCycle =
          target.contractBilling?.billingCycle ?? "month_end";
        const beforeMonthlyYen =
          target.effectiveMonthlyYen ??
          resolveEffectiveMonthlyYen(
            beforePlanCode,
            target.contractBilling?.customMonthlyPriceYen
          );
        const afterMonthlyYen = resolveEffectiveMonthlyYen(
          contractPlanCode,
          contractPriceMode === "custom" ? Number(contractCustomYen) : null
        );
        const priceIncrease = isContractPriceIncrease(
          beforeMonthlyYen,
          afterMonthlyYen
        );
        const auditLogs = target.contractBilling?.auditLogs ?? [];

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sysadmin-contract-modal-title"
            onClick={() => {
              if (!savingContract) setContractModalTenantId(null);
            }}
          >
            <div
              className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto fitcad-table-scroll rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-5 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2
                    id="sysadmin-contract-modal-title"
                    className="text-base font-bold text-slate-900 dark:text-slate-100"
                  >
                    契約変更
                  </h2>
                  <p className="text-slate-500 mt-0.5">
                    対象テナント: {target.name}（#{target.tenantNumber}）
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="閉じる"
                  disabled={savingContract}
                  onClick={() => setContractModalTenantId(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {contractError && (
                <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/60 dark:border-rose-800 px-3 py-2 text-rose-700 dark:text-rose-300 font-medium">
                  {contractError}
                </div>
              )}

              <form
                onSubmit={(e) => void handleSaveContractChange(e)}
                className="space-y-4"
              >
                <div className="space-y-3">
                  <div>
                    <label className="block mb-1.5 font-semibold">プラン変更</label>
                    <div
                      data-testid="contract-modal-plan-select"
                      className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                    >
                      {SYSADMIN_PLAN_OPTIONS.map((opt) => {
                        const selected = contractPlanCode === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            data-testid={`contract-modal-plan-${opt.code}`}
                            aria-pressed={selected}
                            onClick={() => {
                              setContractPlanCode(opt.code);
                              if (contractPriceMode === "standard") {
                                setContractCustomYen(
                                  String(resolveStandardMonthlyYen(opt.code))
                                );
                              }
                            }}
                            className={`rounded-lg border px-2.5 py-2 text-center transition ${
                              selected
                                ? "border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 ring-1 ring-indigo-600"
                                : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700"
                            }`}
                          >
                            <div className="font-bold text-sm leading-tight">
                              {opt.label}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {opt.kana}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">

                  <div>
                    <label className="block mb-1 font-semibold">
                      支払方法の切替
                    </label>
                    <select
                      data-testid="contract-modal-payment-select"
                      value={contractPaymentMethod}
                      onChange={(e) =>
                        setContractPaymentMethod(
                          e.target.value as ContractPaymentMethod
                        )
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    >
                      <option value="card">
                        {CONTRACT_PAYMENT_LABELS.card}
                      </option>
                      <option value="invoice">
                        {CONTRACT_PAYMENT_LABELS.invoice}
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block mb-1 font-semibold">
                      月額料金設定
                    </label>
                    <div className="flex items-center gap-3 mb-1.5">
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="radio"
                          name="contractPriceMode"
                          checked={contractPriceMode === "standard"}
                          onChange={() => {
                            setContractPriceMode("standard");
                            setContractCustomYen(
                              String(resolveStandardMonthlyYen(contractPlanCode))
                            );
                          }}
                        />
                        <span>標準料金のまま</span>
                      </label>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="radio"
                          name="contractPriceMode"
                          checked={contractPriceMode === "custom"}
                          onChange={() => setContractPriceMode("custom")}
                        />
                        <span>個別金額を指定</span>
                      </label>
                    </div>
                    <input
                      type="number"
                      min={0}
                      disabled={contractPriceMode === "standard"}
                      data-testid="contract-modal-custom-price-input"
                      value={
                        contractPriceMode === "standard"
                          ? resolveStandardMonthlyYen(contractPlanCode)
                          : contractCustomYen
                      }
                      onChange={(e) => setContractCustomYen(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-60 px-2.5 py-1.5"
                    />
                  </div>

                  <div>
                    <label className="block mb-1 font-semibold">
                      締め日と請求サイクル
                    </label>
                    <select
                      data-testid="contract-modal-cycle-select"
                      value={contractBillingCycle}
                      onChange={(e) =>
                        setContractBillingCycle(
                          e.target.value as ContractBillingCycle
                        )
                      }
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2"
                    >
                      <option value="month_end">
                        {CONTRACT_BILLING_CYCLE_LABELS.month_end}
                      </option>
                      <option value="day_20">
                        {CONTRACT_BILLING_CYCLE_LABELS.day_20}
                      </option>
                      <option value="contract_date">
                        {CONTRACT_BILLING_CYCLE_LABELS.contract_date}
                      </option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block mb-1 font-semibold">
                      適用タイミング
                    </label>
                    <div className="flex flex-wrap gap-4">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="contractApplyTiming"
                          checked={contractApplyTiming === "immediate"}
                          onChange={() => setContractApplyTiming("immediate")}
                        />
                        <span>{CONTRACT_APPLY_TIMING_LABELS.immediate}</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="contractApplyTiming"
                          checked={contractApplyTiming === "next_cycle"}
                          onChange={() => setContractApplyTiming("next_cycle")}
                        />
                        <span>{CONTRACT_APPLY_TIMING_LABELS.next_cycle}</span>
                      </label>
                    </div>
                  </div>
                  </div>
                </div>

                {/* Individual Discount & Partner Wholesale Section */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    個別値引き設定
                  </div>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block mb-1 font-semibold">値引き種別</label>
                      <select
                        data-testid="contract-discount-kind"
                        value={contractDiscountKind}
                        onChange={(e) =>
                          setContractDiscountKind(e.target.value as DiscountKind)
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      >
                        <option value="none">値引きなし</option>
                        <option value="amount">金額（円）</option>
                        <option value="percent">率（%）</option>
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">
                        値引き値{contractDiscountKind === "percent" ? "（%）" : "（円）"}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={contractDiscountKind === "percent" ? 100 : undefined}
                        disabled={contractDiscountKind === "none"}
                        data-testid="contract-discount-value"
                        value={contractDiscountValue}
                        onChange={(e) => setContractDiscountValue(e.target.value)}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">適用期間</label>
                      <select
                        disabled={contractDiscountKind === "none"}
                        data-testid="contract-discount-duration"
                        value={contractDiscountDuration}
                        onChange={(e) =>
                          setContractDiscountDuration(
                            e.target.value as DiscountDurationType
                          )
                        }
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 disabled:opacity-50"
                      >
                        <option value="forever">継続（ずっと）</option>
                        <option value="months">指定ヶ月数</option>
                        <option value="until_date">期限日指定</option>
                      </select>
                    </div>
                  </div>
                  {contractDiscountKind !== "none" &&
                    contractDiscountDuration === "months" && (
                      <div className="max-w-[180px]">
                        <label className="block mb-1 font-semibold">適用ヶ月数</label>
                        <input
                          type="number"
                          min={1}
                          value={contractDiscountMonths}
                          onChange={(e) => setContractDiscountMonths(e.target.value)}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        />
                      </div>
                    )}
                  {contractDiscountKind !== "none" &&
                    contractDiscountDuration === "until_date" && (
                      <div className="max-w-[200px]">
                        <label className="block mb-1 font-semibold">適用期限日</label>
                        <input
                          type="date"
                          value={contractDiscountExpiresAt.slice(0, 10)}
                          onChange={(e) => setContractDiscountExpiresAt(e.target.value)}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                        />
                      </div>
                    )}
                  <div>
                    <label className="block mb-1 font-semibold">適用理由（社内メモ）</label>
                    <input
                      type="text"
                      value={contractDiscountReason}
                      onChange={(e) => setContractDiscountReason(e.target.value)}
                      placeholder="例: 初期導入キャンペーン値引き"
                      className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                    />
                  </div>
                  {contractDiscountKind !== "none" && (() => {
                    const preview = calculateContractPricingBreakdown({
                      listPriceYen: afterMonthlyYen,
                      discount: {
                        kind: contractDiscountKind,
                        value: Math.max(0, Number(contractDiscountValue) || 0),
                        durationType: "forever",
                        durationMonths: null,
                        startedAt: null,
                        expiresAt: null,
                        reason: "",
                      },
                      wholesaleOverrideYen: contractWholesaleOverride.trim()
                        ? Number(contractWholesaleOverride)
                        : null,
                    });
                    return (
                      <div className="rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono">
                        定価 {formatYen(preview.listPriceYen)} − 値引き {formatYen(preview.discountAmountYen)} ＝ 顧客向け請求ベース {formatYen(preview.customerPriceYen)}
                      </div>
                    );
                  })()}

                  <div className="border-t border-slate-200 dark:border-slate-800 pt-3 grid sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block mb-1 font-semibold">販売会社紐付け</label>
                      <select
                        value={contractPartnerId}
                        onChange={(e) => setContractPartnerId(e.target.value)}
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5"
                      >
                        <option value="">直販（販社なし）</option>
                        {partnerOptions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.companyName} ({p.slug})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block mb-1 font-semibold">仕切り額上書き（円）</label>
                      <input
                        type="number"
                        min={0}
                        disabled={!contractPartnerId}
                        value={contractWholesaleOverride}
                        onChange={(e) => setContractWholesaleOverride(e.target.value)}
                        placeholder="空欄で仕切り率計算"
                        className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 disabled:opacity-50"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 pb-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!contractPartnerId}
                        checked={contractInvoiceEnabled}
                        onChange={(e) => setContractInvoiceEnabled(e.target.checked)}
                      />
                      <span className="font-semibold">請求書発行代行 ON</span>
                    </label>
                  </div>
                </div>

                {/* Before -> After Diff Summary */}
                <div
                  data-testid="contract-modal-diff-summary"
                  className={`rounded-xl border p-4 space-y-1.5 ${
                    priceIncrease
                      ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800"
                      : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60"
                  }`}
                >
                  <div className="font-bold text-slate-800 dark:text-slate-100">
                    変更前 → 変更後の差分確認
                  </div>
                  <div>
                    プラン:{" "}
                    <b>{formatSysadminPlanWithKana(beforePlanCode)}</b> →{" "}
                    <b>{formatSysadminPlanWithKana(contractPlanCode)}</b>
                  </div>
                  <div>
                    料金:{" "}
                    <b>月額 {formatYen(beforeMonthlyYen)}</b> →{" "}
                    <b className={priceIncrease ? "text-rose-600 dark:text-rose-400" : ""}>
                      月額 {formatYen(afterMonthlyYen)}
                    </b>
                    {priceIncrease && (
                      <span className="ml-2 rounded bg-rose-600 text-white px-1.5 py-0.5 text-xs font-bold">
                        値上げ
                      </span>
                    )}
                  </div>
                  <div>
                    支払方法:{" "}
                    <b>{CONTRACT_PAYMENT_SHORT_LABELS[beforePayment]}</b> →{" "}
                    <b>{CONTRACT_PAYMENT_SHORT_LABELS[contractPaymentMethod]}</b>
                  </div>
                  <div>
                    締め日:{" "}
                    <b>{CONTRACT_BILLING_CYCLE_LABELS[beforeCycle]}</b> →{" "}
                    <b>{CONTRACT_BILLING_CYCLE_LABELS[contractBillingCycle]}</b>
                  </div>
                </div>

                {priceIncrease && (
                  <label className="flex items-start gap-2 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="contract-modal-notified-checkbox"
                      checked={contractNotifiedConfirmed}
                      onChange={(e) =>
                        setContractNotifiedConfirmed(e.target.checked)
                      }
                      className="mt-0.5"
                    />
                    <span className="font-bold text-rose-800 dark:text-rose-200">
                      顧客への事前通知済み（新料金が現在より高いため、確認チェックが必須です）
                    </span>
                  </label>
                )}

                <div>
                  <label className="block mb-1 font-semibold">
                    変更メモ（監査ログ / 任意）
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    data-testid="contract-modal-memo-input"
                    placeholder="価格改定理由や交渉メモを入力"
                    value={contractMemo}
                    onChange={(e) => setContractMemo(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={savingContract}
                    onClick={() => setContractModalTenantId(null)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    キャンセル
                  </button>
                  <button
                    type="submit"
                    data-testid="contract-modal-save-btn"
                    disabled={
                      savingContract ||
                      (priceIncrease && !contractNotifiedConfirmed)
                    }
                    className="rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-5 py-2 font-bold"
                  >
                    {savingContract ? "保存中..." : "変更を保存"}
                  </button>
                </div>
              </form>

              {auditLogs.length > 0 && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                  <div className="font-bold text-slate-600 dark:text-slate-300">
                    直近の契約変更履歴（監査ログ）
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1.5">
                    {auditLogs.slice(0, 10).map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex justify-between text-slate-500">
                          <span>{entry.changedBy}</span>
                          <span>
                            {new Date(entry.changedAt).toLocaleString("ja-JP")}
                          </span>
                        </div>
                        <div>
                          {getSysadminPlanLabel(entry.before.planCode)} →{" "}
                          {getSysadminPlanLabel(entry.after.planCode)} / 月額{" "}
                          {formatYen(entry.before.monthlyPriceYen)} →{" "}
                          {formatYen(entry.after.monthlyPriceYen)} /{" "}
                          {CONTRACT_PAYMENT_SHORT_LABELS[entry.before.paymentMethod]}{" "}
                          →{" "}
                          {CONTRACT_PAYMENT_SHORT_LABELS[entry.after.paymentMethod]}
                        </div>
                        {entry.memo && (
                          <div className="text-slate-500">メモ: {entry.memo}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
