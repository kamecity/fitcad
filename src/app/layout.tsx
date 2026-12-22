import type { Metadata } from "next";
import "./globals.css";
import { AppPreferencesProvider } from "@/components/AppPreferencesProvider";

export const metadata: Metadata = {
  title: "FitCAD | 建築現場での実務特化 2D / 2.5D CAD",
  description:
    "プラン図・施工図・納まり図の作成、通り芯基準の2.5D干渉チェック、ピン連携、DXF形式/JWW形式互換、QR図面共有を備えた建築現場での実務特化 2D / 2.5D CAD",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <AppPreferencesProvider>{children}</AppPreferencesProvider>
      </body>
    </html>
  );
}
