import React from "react";
import { PublicSiteShell } from "@/components/PublicSiteShell";

export default function PublicGroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <PublicSiteShell>{children}</PublicSiteShell>;
}
