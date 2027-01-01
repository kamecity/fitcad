"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

const SESSION_STORAGE_KEY = "fitcad_analytics_sid_v1";

const PUBLIC_PATHS = new Set([
  "/",
  "/pricing",
  "/faq",
  "/contact",
  "/legal",
  "/terms",
  "/privacy",
  "/login",
]);

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const existing = window.localStorage.getItem(SESSION_STORAGE_KEY)?.trim();
    if (existing && existing.length >= 8) return existing;
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sid-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return `sid-${Date.now()}`;
  }
}

export function AnalyticsTracker() {
  const pathname = usePathname();
  const lastSentPathRef = useRef<string>("");

  useEffect(() => {
    if (!pathname) return;
    if (pathname.startsWith("/sysadmin") || pathname.startsWith("/partner")) {
      return;
    }
    if (lastSentPathRef.current === pathname) {
      return;
    }
    lastSentPathRef.current = pathname;

    const isPublic =
      PUBLIC_PATHS.has(pathname) ||
      pathname.startsWith("/v/") ||
      pathname.startsWith("/inquiry/") ||
      pathname.startsWith("/invite/");

    const payload = {
      sessionId: getOrCreateSessionId(),
      scope: isPublic ? "public" : "app",
      path: pathname,
      action: "page_view",
    };

    void fetch("/api/public/analytics/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
