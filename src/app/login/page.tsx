import { isLocalDevLoginEnabled, isFirebaseClientConfigured } from "@/lib/session";
import { LoginClient } from "./LoginClient";

export default function LoginPage() {
  const showDevLogin = isLocalDevLoginEnabled();
  const firebaseReady = isFirebaseClientConfigured();

  return (
    <LoginClient
      showDevLogin={showDevLogin}
      firebaseReady={firebaseReady}
    />
  );
}
