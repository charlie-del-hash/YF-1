import type { Locale } from "./types";

/**
 * Number, money and date formatting. Spain first: euros everywhere, es-ES
 * conventions (1.234,56 €), dates in Europe/Madrid. Money arrives as integer
 * cents and is only turned into euros here, for display.
 */

const TIME_ZONE = "Europe/Madrid";

function intlLocale(locale: Locale) {
  return locale === "en" ? "en-GB" : "es-ES";
}

export function formatEUR(cents: number, locale: Locale, opts: { decimals?: boolean } = {}): string {
  const decimals = opts.decimals ?? Math.abs(cents) % 100 !== 0;
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
    // es-ES leaves four-digit numbers ungrouped ("1500 €"), which reads as
    // inconsistent next to "66.000 €" in a money app. Always group.
    useGrouping: "always" as unknown as boolean,
  }).format(cents / 100);
}

export function formatNumber(n: number, locale: Locale, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits, useGrouping: "always" as unknown as boolean }).format(n);
}

/** ratio 0.344 -> "34,4 %" */
export function formatPercent(ratio: number, locale: Locale, digits = 1): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "percent",
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(ratio);
}

/** "2026-07" -> "julio de 2026" */
export function formatMonth(month: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric", timeZone: TIME_ZONE }).format(new Date(`${month}-15T12:00:00Z`));
}

export function formatDate(iso: string | Date, locale: Locale): string {
  const d = typeof iso === "string" ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso) : iso;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(d);
}

export function formatDateTime(iso: string | Date, locale: Locale): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: TIME_ZONE,
  }).format(d);
}

export function formatTime(iso: string | Date, locale: Locale): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: TIME_ZONE,
  }).format(d);
}

/** Today's date in Madrid as YYYY-MM-DD. */
export function todayMadrid(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts;
}

/**
 * Short axis labels ("50 k€", "1,2 M€"). Written by hand: Intl's compact
 * currency notation differs between ICU versions (server vs browser), which
 * breaks hydration.
 */
export function formatEURCompact(cents: number, locale: Locale): string {
  const euros = cents / 100;
  const sep = locale === "en" ? "." : ",";
  const short = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", sep));
  if (Math.abs(euros) >= 1_000_000) return locale === "en" ? `€${short(Math.round(euros / 100_000) / 10)}M` : `${short(Math.round(euros / 100_000) / 10)} M€`;
  if (Math.abs(euros) >= 1_000) return locale === "en" ? `€${short(Math.round(euros / 100) / 10)}k` : `${short(Math.round(euros / 100) / 10)} k€`;
  return locale === "en" ? `€${Math.round(euros)}` : `${Math.round(euros)} €`;
}
