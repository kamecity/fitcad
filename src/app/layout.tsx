import type { Metadata } from "next";
import "./globals.css";
import { AppPreferencesProvider } from "@/components/AppPreferencesProvider";

export const metadata: Metadata = {
  title: "FitCAD | 建築現場での実務特化 2D CAD",
  description:
    "プラン図、施工図、納まり図の作成、通り芯基準の干渉チェック機能、ピン連携、DXF形式とJWW形式の入出力、QR図面共有を備えた建築現場での実務特化 2D CAD",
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
