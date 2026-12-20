import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getI18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { m } = await getI18n();
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">{m.errors.notFoundTitle}</h1>
      <p className="text-muted-foreground">{m.errors.notFoundBody}</p>
      <Button asChild>
        <Link href="/">{m.errors.goHome}</Link>
      </Button>
    </main>
  );
}
