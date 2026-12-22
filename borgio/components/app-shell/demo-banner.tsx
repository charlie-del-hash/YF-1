import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";

export async function DemoBanner() {
  const { m } = await getI18n();
  return (
    <div role="note" className="flex items-center gap-2 bg-[oklch(0.33_0.07_60)] px-4 py-1.5 text-sm text-white" data-testid="demo-banner">
      <FlaskConical aria-hidden className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 truncate" title={m.demo.banner}>{m.demo.bannerShort}</p>
      <Link href="/login" className="shrink-0 font-semibold underline underline-offset-4">
        {m.demo.bannerCta}
      </Link>
    </div>
  );
}
