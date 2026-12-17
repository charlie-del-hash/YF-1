/**
 * Dorsal is closed (CLAUDE.md decision 77).
 *
 * While it is, middleware.ts answers every route with the notice at /cerrado,
 * except the notice itself and the legal pages. Those stay readable because
 * they are where a person finds out what is held about them and who to ask.
 * Sign-in, the authed shell, share links and server actions all close with
 * everything else.
 *
 * Reopening is reverting the commit that added this file, once migration 0014
 * is on the live project. There is no flag, on purpose.
 */
export const CLOSED_PATH = '/cerrado';

const REACHABLE_WHILE_CLOSED = [CLOSED_PATH, '/legal'];

export function reachableWhileClosed(pathname: string): boolean {
  return REACHABLE_WHILE_CLOSED.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
