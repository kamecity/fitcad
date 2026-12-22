import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { findGuestDeviceByToken, GUEST_COOKIE_NAME } from "@/lib/guest-device";
import { GuestPortalClient } from "./GuestPortalClient";

export default async function GuestPortalPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  const guest = await findGuestDeviceByToken(token);
  if (!guest) {
    notFound();
  }

  return <GuestPortalClient initialDisplayName={guest.displayName || "ゲスト"} />;
}
