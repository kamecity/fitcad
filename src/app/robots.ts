import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const origin = (process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || "https://fitcad.app").replace(/\/$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/pricing", "/faq", "/legal", "/terms", "/privacy", "/contact"],
        disallow: [
          "/partner",
          "/partner/",
          "/inquiry/",
          "/sysadmin",
          "/sysadmin/",
          "/api/",
          "/projects",
          "/shares",
          "/schedules/",
          "/admin",
          "/settings",
          "/editor/",
          "/clash-check",
          "/tasks",
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
