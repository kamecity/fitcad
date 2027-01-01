import React from "react";
import { isFirebaseClientConfigured } from "@/lib/session";
import { PartnerPortalClient } from "./PartnerPortalClient";

export const dynamic = "force-dynamic";

export default function PartnerPage() {
  return (
    <PartnerPortalClient firebaseReady={isFirebaseClientConfigured()} />
  );
}
