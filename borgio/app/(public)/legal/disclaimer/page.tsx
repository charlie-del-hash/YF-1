import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { getLocale } from "@/lib/i18n/server";
import { legalDoc } from "@/lib/legal/content";

export async function generateMetadata(): Promise<Metadata> {
  return { title: legalDoc("disclaimer", await getLocale()).title };
}

export default function Page() {
  return <LegalPage doc="disclaimer" />;
}
