import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = (process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || "https://fitcad.app").replace(/\/$/, "");
  const now = new Date();
  // /partner 配下、管理画面、会員画面はサイトマップに一切含めない
  const paths = ["/", "/pricing", "/faq", "/legal", "/terms", "/privacy", "/contact"];
  return paths.map((p) => ({
    url: `${origin}${p === "/" ? "" : p}`,
    lastModified: now,
    changeFrequency: p === "/" || p === "/pricing" ? "weekly" : "monthly",
    priority: p === "/" ? 1 : p === "/pricing" ? 0.9 : 0.6,
  }));
}
