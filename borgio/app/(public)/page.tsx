import Link from "next/link";
import { Bot, FileCheck2, Home, ShieldCheck } from "lucide-react";
import { DemoButton } from "@/components/public/demo-button";
import { WaitlistForm } from "@/components/public/waitlist-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getI18n } from "@/lib/i18n/server";

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const [{ m }, sp] = await Promise.all([getI18n(), searchParams]);
  const pillars = [
    { icon: FileCheck2, title: m.landing.pillarPassportTitle, body: m.landing.pillarPassportBody },
    { icon: Bot, title: m.landing.pillarAgentsTitle, body: m.landing.pillarAgentsBody },
    { icon: ShieldCheck, title: m.landing.pillarTrustTitle, body: m.landing.pillarTrustBody },
  ];
  return (
    <>
      {sp.deleted === "1" && (
        <p role="status" className="bg-success/10 px-4 py-3 text-center text-sm font-medium text-success" data-testid="account-deleted">
          {m.settings.deleted}
        </p>
      )}
      <section className="border-b bg-gradient-to-b from-accent/60 to-background">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 md:py-20">
          <div className="max-w-3xl space-y-5">
            <h1 className="text-balance text-4xl font-semibold tracking-tight md:text-5xl">{m.landing.heroTitle}</h1>
            <p className="text-pretty text-lg text-muted-foreground">{m.landing.heroBody}</p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <DemoButton size="lg" label={m.landing.ctaDemo} />
              <Button asChild size="lg" variant="outline">
                <Link href="/login">{m.landing.ctaSignUp}</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="pillars" className="mx-auto max-w-6xl px-4 py-14">
        <h2 id="pillars" className="mb-6 text-2xl font-semibold">{m.landing.pillarsTitle}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {pillars.map((p) => (
            <Card key={p.title}>
              <CardHeader>
                <p.icon aria-hidden className="mb-2 size-6 text-primary" />
                <CardTitle>{p.title}</CardTitle>
                <CardDescription>{p.body}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="flagship" className="mx-auto max-w-6xl px-4 pb-14">
        <Card className="bg-primary text-primary-foreground">
          <CardHeader>
            <Home aria-hidden className="mb-2 size-6" />
            <CardTitle id="flagship" className="text-xl">{m.landing.flagshipTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="max-w-3xl opacity-90">{m.landing.flagshipBody}</p>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="waitlist" className="mx-auto max-w-6xl px-4 pb-16">
        <Card>
          <CardHeader>
            <CardTitle id="waitlist">{m.landing.waitlistTitle}</CardTitle>
            <CardDescription>{m.landing.waitlistBody}</CardDescription>
          </CardHeader>
          <CardContent>
            <WaitlistForm source="landing" />
          </CardContent>
        </Card>
      </section>
    </>
  );
}
