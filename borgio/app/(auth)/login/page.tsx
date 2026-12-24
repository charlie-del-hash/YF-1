import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { BrandMark, BrandName } from "@/components/brand";
import { LanguageSwitch } from "@/components/language-switch";
import { DemoButton } from "@/components/public/demo-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { signInWithGoogle } from "@/features/auth/actions";
import { getViewer, safeNext } from "@/lib/auth";
import { googleAuthEnabled } from "@/lib/env";
import { getI18n } from "@/lib/i18n/server";

/** Why /auth/callback sent the visitor back here (DECISIONS.md D33). */
const LINK_ERRORS: Record<string, "linkExpired" | "linkOtherBrowser" | "linkLate"> = {
  link: "linkExpired",
  link_browser: "linkOtherBrowser",
  link_late: "linkLate",
};

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.nav.signIn };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const [{ m }, viewer] = await Promise.all([getI18n(), getViewer()]);
  if (viewer && !viewer.isAnonymous) redirect(next);

  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-gradient-to-b from-accent/50 to-background p-4">
      <div className="flex w-full max-w-sm items-center justify-between">
        <Link href="/" className="flex items-center gap-2 rounded-md">
          <BrandMark />
          <BrandName />
        </Link>
        <LanguageSwitch compact />
      </div>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h1 className="text-xl font-semibold leading-tight">{m.auth.title}</h1>
          <CardDescription>{m.auth.subtitle}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {sp.error && (
            <Alert variant="destructive" data-testid="login-error">
              <AlertDescription>{Object.hasOwn(LINK_ERRORS, sp.error) ? m.auth[LINK_ERRORS[sp.error]] : m.common.errorGeneric}</AlertDescription>
            </Alert>
          )}
          <LoginForm next={next} />
          {googleAuthEnabled() && (
            <form action={signInWithGoogle}>
              <input type="hidden" name="next" value={next} />
              <Button type="submit" variant="outline" className="w-full">
                {m.auth.google}
              </Button>
            </form>
          )}
          <p className="text-xs text-muted-foreground">
            {m.auth.termsNotice.split(/(\{terms\}|\{privacy\})/).map((part, i) =>
              part === "{terms}" ? (
                <Link key={i} href="/legal/terms" className="underline">{m.auth.termsLink}</Link>
              ) : part === "{privacy}" ? (
                <Link key={i} href="/legal/privacy" className="underline">{m.auth.privacyLink}</Link>
              ) : (
                part
              ),
            )}
          </p>
          <Separator />
          <div className="grid gap-2 text-center text-sm">
            <span className="text-muted-foreground">{m.auth.orDemo}</span>
            <DemoButton variant="secondary" />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
