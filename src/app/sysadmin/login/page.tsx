import { notFound, redirect } from "next/navigation";
import {
  evaluateSysadminGateFromServerHeaders,
  getSysadminAuthenticatedContext,
} from "@/lib/auth-guard";
import {
  isFirebaseClientConfigured,
  isLocalDevLoginEnabled,
} from "@/lib/session";
import { SysadminLoginClient } from "./SysadminLoginClient";

export default async function SysadminLoginPage() {
  const gate = await evaluateSysadminGateFromServerHeaders();
  if (!gate.allowed || gate.via === "blocked") {
    notFound();
  }

  const ctx = await getSysadminAuthenticatedContext("/sysadmin/login", {
    silentNoSession: true,
  });
  if (ctx) {
    redirect("/sysadmin");
  }

  return (
    <SysadminLoginClient
      firebaseReady={isFirebaseClientConfigured()}
      showDevLogin={isLocalDevLoginEnabled()}
      gateVia={gate.via}
    />
  );
}
