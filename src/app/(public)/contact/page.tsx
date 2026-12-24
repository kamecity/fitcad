import React from "react";
import type { Metadata } from "next";
import { ContactFormClient } from "./ContactFormClient";

export const metadata: Metadata = {
  title: "お問い合わせ | FitCAD",
  description: "FitCAD へのお問い合わせフォーム",
};

export default function ContactPage() {
  return <ContactFormClient />;
}
