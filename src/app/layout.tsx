import type { Metadata } from "next";
import "./globals.css";
import { AppPreferencesProvider } from "@/components/AppPreferencesProvider";

export const metadata: Metadata = {
  title: "FitCAD | 中小ゼネコン・施工管理特化 2D CAD システム",
  description:
    "プラン図・施工図・納まり図の作成、通り芯基準調整、干渉確認、DXF/JWW互換、QR図面共有を備えた現場施工管理向け 2D CAD",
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
