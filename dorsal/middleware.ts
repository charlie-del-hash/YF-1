import { NextResponse, type NextRequest } from 'next/server';
import { CLOSED_PATH, reachableWhileClosed } from '@/lib/closed';

/**
 * Dorsal is closed (CLAUDE.md decision 77): every route but the notice and the
 * legal pages is rewritten to the notice. The session refresh in
 * lib/supabase/middleware.ts is not called while closed, because nothing that
 * stays reachable needs a session. Reverting the commit that made this change
 * restores it.
 */
export async function middleware(request: NextRequest) {
  if (reachableWhileClosed(request.nextUrl.pathname)) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = CLOSED_PATH;
  url.search = '';
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: [
    // Everything except static assets and images.
    //
    // `sw.js` is in this list because it was not, and the e2e run caught it:
    // the auth gate answered the service worker's own script with a redirect
    // to /entrar, so registration failed for everyone who was not already
    // signed in — which is everyone, the first time. A service worker is a
    // static file and there is nothing for a session check to decide about it.
    '/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)',
  ],
};
