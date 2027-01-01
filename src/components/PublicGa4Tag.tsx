"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

const GA4_ID_REGEX = /^G-[A-Z0-9]{4,20}$/;
const GA4_SCRIPT_ATTR = "data-fitcad-ga4-id";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * 公開・販売用ページ（PublicSiteShell 配下）のみで GA4 を動的に読み込むコンポーネント。
 * sysadmin で有効かつ妥当な測定IDが DB に保存されている場合のみスクリプトを挿入する。
 * ログイン後画面には一切マウントしない。
 */
export function PublicGa4Tag() {
  const pathname = usePathname();
  const [measurementId, setMeasurementId] = useState<string>("");
  const configuredIdRef = useRef<string>("");

  useEffect(() => {
    let active = true;
    void fetch("/api/public/analytics-config", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ga4Enabled?: boolean; ga4MeasurementId?: string } | null) => {
        if (!active || !data) return;
        const id =
          data.ga4Enabled === true &&
          typeof data.ga4MeasurementId === "string" &&
          GA4_ID_REGEX.test(data.ga4MeasurementId.trim())
            ? data.ga4MeasurementId.trim()
            : "";
        setMeasurementId(id);
      })
      .catch(() => {
        if (active) setMeasurementId("");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!measurementId || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    if (!window.dataLayer) {
      window.dataLayer = [];
    }
    if (!window.gtag) {
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
    }

    const existingScript = document.querySelector(
      `script[${GA4_SCRIPT_ATTR}="${measurementId}"]`
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
      script.setAttribute(GA4_SCRIPT_ATTR, measurementId);
      document.head.appendChild(script);
    }

    if (configuredIdRef.current !== measurementId) {
      window.gtag("js", new Date());
      configuredIdRef.current = measurementId;
    }

    window.gtag("config", measurementId, {
      page_path: pathname || "/",
    });
  }, [measurementId, pathname]);

  return null;
}
