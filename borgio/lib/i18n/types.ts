import type { es } from "./es";

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** The shape every dictionary must have: the Spanish keys, any string values. */
export type Messages = Widen<typeof es>;

export const LOCALES = ["es", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "es";
export const LOCALE_COOKIE = "borgio_locale";

export function isLocale(v: unknown): v is Locale {
  return v === "es" || v === "en";
}
