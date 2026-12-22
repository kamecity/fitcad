import { notFound } from "next/navigation";
import { getAuthenticatedContext } from "@/lib/auth-guard";
import { normalizeUserDeviceSettings } from "@/lib/device-settings";
import { DeviceSettingsClient } from "./DeviceSettingsClient";

export default async function DeviceSettingsPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    notFound();
  }

  const initialDeviceSettings = normalizeUserDeviceSettings(
    ctx.user.deviceSettings,
    {
      preferredTheme: ctx.user.preferredTheme,
      showCanvasGrid: ctx.user.showCanvasGrid,
    }
  );

  return (
    <DeviceSettingsClient
      navUser={{
        displayName: ctx.user.displayName,
        email: ctx.user.email,
        tenantName: ctx.tenant.name,
        tenantCode: ctx.tenant.tenantCode,
        planType: ctx.tenant.planType,
        systemRole: ctx.user.systemRole,
        impersonatedByUserId: ctx.session.impersonatedByUserId ?? null,
      }}
      initialDeviceSettings={initialDeviceSettings}
    />
  );
}
