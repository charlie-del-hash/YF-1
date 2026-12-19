import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { WaitlistForm } from "@/components/public/waitlist-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.pricing.title };
}

export default async function PricingPage() {
  const { m } = await getI18n();
  const t = m.pricing;
  const tiers = [
    { key: "free", tier: t.free, highlight: false },
    { key: "plus", tier: t.plus, highlight: true },
    { key: "pro", tier: t.pro, highlight: false },
  ] as const;
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12">
      <header className="space-y-2">
        <Badge variant="warning">{t.earlyAccess}</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
        <p className="max-w-2xl text-muted-foreground">{t.subtitle}</p>
      </header>
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {tiers.map(({ key, tier, highlight }) => (
          <li key={key}>
            <Card className={cn("h-full", highlight && "border-primary shadow-md")} data-tier={key}>
              <CardHeader>
                <CardTitle>{tier.name}</CardTitle>
                <p>
                  <span className="text-3xl font-semibold tabular-nums">{tier.price}</span>
                  {key !== "free" && <span className="text-muted-foreground">{t.perMonth}</span>}
                </p>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4">
                <ul className="flex-1 space-y-2 text-sm">
                  {tier.features.map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                      {f}
                    </li>
                  ))}
                </ul>
                {key === "free" ? (
                  <Button asChild>
                    <Link href="/login">{t.ctaFree}</Link>
                  </Button>
                ) : (
                  <details className="text-sm">
                    <summary className="cursor-pointer list-none">
                      <span className={cn("inline-flex h-10 w-full items-center justify-center rounded-md border px-4 font-medium", highlight && "border-primary bg-primary text-primary-foreground")}>
                        {t.ctaWaitlist}
                      </span>
                    </summary>
                    <div className="mt-3">
                      <WaitlistForm source={`pricing_${key}`} />
                    </div>
                  </details>
                )}
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <Card className="border-dashed">
        <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              {t.b2b.name} <Badge variant="secondary">{t.b2b.note}</Badge>
            </CardTitle>
            <CardDescription>{t.b2b.features.join(" · ")}</CardDescription>
          </div>
          <p className="text-2xl font-semibold tabular-nums">
            {t.b2b.price}
            <span className="text-base font-normal text-muted-foreground">{t.perMonth}</span>
          </p>
        </CardHeader>
      </Card>
      <p className="text-sm text-muted-foreground">{t.noPayments}</p>
    </div>
  );
}
