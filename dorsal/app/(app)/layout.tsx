import { Fragment } from 'react';
import { redirect } from 'next/navigation';
import { NavLink } from '@/components/nav-link';
import { copy } from '@/lib/copy/es-ES';
import { createClient } from '@/lib/supabase/server';
import { isAdmin } from '@/features/safety/queries';

/**
 * The authed shell. Middleware already redirects signed-out requests; this
 * second check is what makes a route that someone adds later safe by default.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect('/entrar');

  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', auth.user.id)
    .maybeSingle();
  if (!profile) redirect('/alta');

  const moderator = await isAdmin();

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-2 pt-5">
      <main id="main" className="flex flex-1 flex-col">
        {/* Not decoration. The page can still be on its way when React starts
            hydrating, and a piece that has not arrived as the *direct* child of
            an element makes React begin that element twice, lose its place and
            throw the whole screen away (#418) — a few loads in every hundred on
            a busy server. Decision 93. The key is what keeps it: without one the
            fragment is dropped before it is sent. */}
        <Fragment key="page">{children}</Fragment>
      </main>
      <nav className="mt-4 flex border-t border-borde" aria-label={copy.app.name}>
        <NavLink href="/planes">{copy.nav.deck}</NavLink>
        <NavLink href="/mis-planes">{copy.nav.myPlans}</NavLink>
        <NavLink href="/planes/nuevo">{copy.nav.create}</NavLink>
        <NavLink href="/mi-dorsal">{copy.nav.profile}</NavLink>
        {moderator ? <NavLink href="/admin">{copy.admin.title}</NavLink> : null}
      </nav>
    </div>
  );
}
