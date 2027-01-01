import type { Metadata } from "next";
import "./globals.css";
import { AppPreferencesProvider } from "@/components/AppPreferencesProvider";
import { AnalyticsTracker } from "@/components/AnalyticsTracker";

export const metadata: Metadata = {
  title: "FitCAD | 建築現場での実務特化CAD",
  description:
    "プラン図、施工図、納まり図の作成、通り芯基準の3Dモデルと干渉チェック、ピン連携、DXF形式とJWW形式の入出力、QR図面共有を備えた建築現場での実務特化CAD",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var v=localStorage.getItem("fitcad_font_size_percent");if(v==="100"||v==="108"||v==="116"||v==="125"||v==="135"){document.documentElement.style.setProperty("--fitcad-font-scale",v+"%");document.documentElement.dataset.fontScale=v;}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-screen antialiased">
        <AppPreferencesProvider>
          <AnalyticsTracker />
          {children}
        </AppPreferencesProvider>
      </body>
    </html>
  );
}
