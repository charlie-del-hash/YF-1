import { Languages } from "lucide-react";
import { setLocale } from "@/features/i18n/actions";
import { getI18n } from "@/lib/i18n/server";
import { Button } from "@/components/ui/button";

/** A form, so it works without JavaScript too. */
export async function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const { locale, m } = await getI18n();
  const target = locale === "es" ? "en" : "es";
  const label = target === "en" ? m.common.switchToEnglish : m.common.switchToSpanish;
  return (
    <form action={setLocale}>
      <input type="hidden" name="locale" value={target} />
      {/* The accessible name starts with the visible text (WCAG 2.5.3, label in name). */}
      <Button type="submit" variant="ghost" size="sm" lang={target} data-testid="language-switch">
        <Languages aria-hidden />
        {compact ? target.toUpperCase() : label}
        {compact && <span className="sr-only"> · {label}</span>}
      </Button>
    </form>
  );
}
