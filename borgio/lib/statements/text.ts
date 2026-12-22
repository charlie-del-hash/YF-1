/**
 * The text of a movement as the rules read it: upper case, without accents,
 * and with punctuation as spaces, so "COM. PROP.", "TRF.JUAN" and
 * "TRANS /ANA" have their words apart.
 */
export const upper = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9ºª&+%]+/g, " ")
    .trim();
