import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "販売パートナーポータル | FitCAD",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function PartnerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="min-h-screen bg-slate-50 dark:bg-slate-950">{children}</div>;
}
