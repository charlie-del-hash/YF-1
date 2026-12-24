/**
 * Where to send somebody once they are in: `?volver=` and nowhere else.
 *
 * It arrives in a URL anybody can write, so it is a path on this site or it is
 * nothing. `//elsewhere.com` and `/\elsewhere.com` both start with a slash and
 * both leave.
 */
export function returnPath(value: string | null | undefined): string | null {
  if (!value || !/^\/(?![/\\])/.test(value) || /[\u0000-\u001f\\]/.test(value)) return null;
  return value;
}

/** `?volver=…` for a link or a redirect, or nothing at all. */
export function returnQuery(value: string | null | undefined): string {
  const path = returnPath(value);
  return path ? `?volver=${encodeURIComponent(path)}` : '';
}
