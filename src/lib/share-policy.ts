import type { EffectivePlanEntitlements } from "@/lib/plan-entitlements";

export const GUEST_SHARE_DAYS = 7;
export const DAY_MS = 24 * 60 * 60 * 1000;

export interface PolicyBoolRule {
  value: boolean;
  locked: boolean;
}

export interface PolicyExpiryRule {
  defaultDays: number;
  maxDays: number;
  locked: boolean;
}

export interface ExternalSharePolicy {
  disableDownload: PolicyBoolRule;
  disableCopy: PolicyBoolRule;
  disableReshare: PolicyBoolRule;
  maxExpiresDays: PolicyExpiryRule;
}

export interface ShareControlRequest {
  disableDownload?: boolean;
  disableCopy?: boolean;
  disableReshare?: boolean;
  expiresInDays?: number | null;
}

export interface EffectiveShareSettings {
  disableDownload: boolean;
  disableCopy: boolean;
  disableReshare: boolean;
  expiresInDays: number;
  expiresAt: Date;
  guestExpiresAt: Date;
}

export type ShareAccessState =
  | "not_found"
  | "active"
  | "guest_expired_can_extend"
  | "expired";

function asObj(val: unknown): Record<string, unknown> {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function clampDays(val: unknown, fallback: number, maxDays: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  const rounded = Math.round(val);
  if (rounded < 1) return fallback;
  return Math.min(Math.max(1, maxDays), rounded);
}

export function getDefaultExternalSharePolicy(
  entitlements: Pick<EffectivePlanEntitlements, "shareMaxExpiresDays">
): ExternalSharePolicy {
  const planMax = Math.max(GUEST_SHARE_DAYS, entitlements.shareMaxExpiresDays || 90);
  return {
    disableDownload: { value: false, locked: false },
    disableCopy: { value: false, locked: false },
    disableReshare: { value: false, locked: false },
    maxExpiresDays: {
      defaultDays: Math.min(GUEST_SHARE_DAYS, planMax),
      maxDays: planMax,
      locked: false,
    },
  };
}

export function readTenantExternalSharePolicy(
  featureFlags: unknown,
  entitlements: Pick<EffectivePlanEntitlements, "sharePolicyAllowed" | "shareMaxExpiresDays">
): ExternalSharePolicy {
  const defaults = getDefaultExternalSharePolicy(entitlements);
  if (!entitlements.sharePolicyAllowed) {
    return defaults;
  }
  const root = asObj(featureFlags);
  const raw = asObj(root.externalSharePolicy);
  const planMax = Math.max(GUEST_SHARE_DAYS, entitlements.shareMaxExpiresDays || 90);

  const readBool = (k: keyof Pick<ExternalSharePolicy, "disableDownload" | "disableCopy" | "disableReshare">): PolicyBoolRule => {
    const item = asObj(raw[k]);
    return {
      value: Boolean(item.value),
      locked: Boolean(item.locked),
    };
  };

  const exp = asObj(raw.maxExpiresDays);
  const maxDays = clampDays(exp.maxDays, planMax, planMax);
  const defaultDays = clampDays(
    exp.defaultDays,
    Math.min(GUEST_SHARE_DAYS, maxDays),
    maxDays
  );

  return {
    disableDownload: readBool("disableDownload"),
    disableCopy: readBool("disableCopy"),
    disableReshare: readBool("disableReshare"),
    maxExpiresDays: {
      defaultDays,
      maxDays,
      locked: Boolean(exp.locked),
    },
  };
}

export function mergeExternalSharePolicyIntoFeatureFlags(
  existingFlags: unknown,
  policy: ExternalSharePolicy
): Record<string, unknown> {
  const root = asObj(existingFlags);
  return {
    ...root,
    externalSharePolicy: policy,
  };
}

export function sanitizeExternalSharePolicyPatch(
  input: unknown,
  current: ExternalSharePolicy,
  entitlements: Pick<EffectivePlanEntitlements, "shareMaxExpiresDays">
): ExternalSharePolicy {
  const raw = asObj(input);
  const planMax = Math.max(GUEST_SHARE_DAYS, entitlements.shareMaxExpiresDays || 90);

  const patchBool = (
    key: "disableDownload" | "disableCopy" | "disableReshare"
  ): PolicyBoolRule => {
    const node = asObj(raw[key]);
    return {
      value:
        typeof node.value === "boolean" ? node.value : current[key].value,
      locked:
        typeof node.locked === "boolean" ? node.locked : current[key].locked,
    };
  };

  const exp = asObj(raw.maxExpiresDays);
  const nextMaxDays = clampDays(
    exp.maxDays,
    Math.min(current.maxExpiresDays.maxDays, planMax),
    planMax
  );
  const nextDefaultDays = clampDays(
    exp.defaultDays,
    Math.min(current.maxExpiresDays.defaultDays, nextMaxDays),
    nextMaxDays
  );

  return {
    disableDownload: patchBool("disableDownload"),
    disableCopy: patchBool("disableCopy"),
    disableReshare: patchBool("disableReshare"),
    maxExpiresDays: {
      defaultDays: nextDefaultDays,
      maxDays: nextMaxDays,
      locked:
        typeof exp.locked === "boolean"
          ? exp.locked
          : current.maxExpiresDays.locked,
    },
  };
}

export function resolveEffectiveShareSettings(params: {
  requested: ShareControlRequest;
  policy: ExternalSharePolicy;
  entitlements: Pick<EffectivePlanEntitlements, "sharePolicyAllowed" | "shareMaxExpiresDays">;
  now?: Date;
}): EffectiveShareSettings {
  const now = params.now || new Date();
  const { requested, policy, entitlements } = params;
  const planMax = Math.max(GUEST_SHARE_DAYS, entitlements.shareMaxExpiresDays || 90);
  const effectiveMaxDays = entitlements.sharePolicyAllowed
    ? Math.min(policy.maxExpiresDays.maxDays, planMax)
    : planMax;

  const resolveBool = (
    rule: PolicyBoolRule,
    reqVal: boolean | undefined
  ): boolean => {
    if (!entitlements.sharePolicyAllowed) return false;
    if (rule.locked) return rule.value;
    return typeof reqVal === "boolean" ? reqVal : rule.value;
  };

  const disableDownload = resolveBool(
    policy.disableDownload,
    requested.disableDownload
  );
  const disableCopy = resolveBool(policy.disableCopy, requested.disableCopy);
  const disableReshare = resolveBool(
    policy.disableReshare,
    requested.disableReshare
  );

  let expiresInDays: number;
  if (entitlements.sharePolicyAllowed && policy.maxExpiresDays.locked) {
    expiresInDays = Math.min(policy.maxExpiresDays.defaultDays, effectiveMaxDays);
  } else if (
    typeof requested.expiresInDays === "number" &&
    Number.isFinite(requested.expiresInDays) &&
    requested.expiresInDays > 0
  ) {
    expiresInDays = Math.min(Math.round(requested.expiresInDays), effectiveMaxDays);
  } else {
    expiresInDays = Math.min(policy.maxExpiresDays.defaultDays, effectiveMaxDays);
  }

  expiresInDays = Math.max(1, Math.min(effectiveMaxDays, expiresInDays));

  const expiresAt = new Date(now.getTime() + expiresInDays * DAY_MS);
  const guestCapMs = now.getTime() + GUEST_SHARE_DAYS * DAY_MS;
  const guestExpiresAt = new Date(Math.min(expiresAt.getTime(), guestCapMs));

  return {
    disableDownload,
    disableCopy,
    disableReshare,
    expiresInDays,
    expiresAt,
    guestExpiresAt,
  };
}

export function evaluateShareAccessState(params: {
  isActive: boolean;
  expiresAt: Date | string | null | undefined;
  guestExpiresAt?: Date | string | null | undefined;
  createdAt?: Date | string | null | undefined;
  isAuthenticated: boolean;
  now?: Date;
}): ShareAccessState {
  if (!params.isActive) return "not_found";
  const nowMs = (params.now || new Date()).getTime();
  const toMs = (v: Date | string | null | undefined): number | null => {
    if (!v) return null;
    const ms = v instanceof Date ? v.getTime() : new Date(v).getTime();
    return Number.isNaN(ms) ? null : ms;
  };

  const accountExpMs = toMs(params.expiresAt);
  if (accountExpMs !== null && accountExpMs < nowMs) {
    return "expired";
  }

  if (!params.isAuthenticated) {
    let guestExpMs = toMs(params.guestExpiresAt);
    if (guestExpMs === null) {
      const createdMs = toMs(params.createdAt);
      if (createdMs !== null) {
        const fallback = createdMs + GUEST_SHARE_DAYS * DAY_MS;
        guestExpMs =
          accountExpMs !== null ? Math.min(accountExpMs, fallback) : fallback;
      }
    }
    if (guestExpMs !== null && guestExpMs < nowMs) {
      return "guest_expired_can_extend";
    }
  }

  return "active";
}

export function computeRemainingDays(
  target: Date | string | null | undefined,
  now = new Date()
): number | null {
  if (!target) return null;
  const ms = target instanceof Date ? target.getTime() : new Date(target).getTime();
  if (Number.isNaN(ms)) return null;
  const diff = ms - now.getTime();
  if (diff <= 0) return 0;
  return Math.ceil(diff / DAY_MS);
}
