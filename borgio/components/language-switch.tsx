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
      <Button type="submit" variant="ghost" size="sm" lang={target} aria-label={`${m.common.language}: ${label}`}>
        <Languages />
        {compact ? target.toUpperCase() : label}
      </Button>
    </form>
  );
}
