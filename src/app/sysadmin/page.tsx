import { notFound, redirect } from "next/navigation";
import {
  evaluateSysadminGateFromServerHeaders,
  getSysadminAuthenticatedContext,
} from "@/lib/auth-guard";
import { SysadminClient } from "./SysadminClient";

export default async function SysadminPage() {
  const gate = await evaluateSysadminGateFromServerHeaders();
  if (!gate.allowed || gate.via === "blocked") {
    // 固定IP または承認済み端末 のどちらも満たさない場合は 0バイト 404
    notFound();
  }

  const ctx = await getSysadminAuthenticatedContext("/sysadmin", {
    silentNoSession: true,
  });
  if (!ctx) {
    redirect("/sysadmin/login");
  }

  return (
    <SysadminClient
      sysadminUser={{
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        gateVia: ctx.gateVia,
      }}
    />
  );
}
