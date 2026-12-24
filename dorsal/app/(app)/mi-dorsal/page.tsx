import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bib } from '@/components/ui/bib';
import { copy } from '@/lib/copy/es-ES';
import { formatLevel, getSport } from '@/lib/levels';
import { createClient } from '@/lib/supabase/server';
import { formatPalabra } from '@/features/reliability/palabra';
import { getPalabra } from '@/features/reliability/queries';
import { Avatar } from '@/components/ui/avatar';
import { PhotoPanel } from '@/features/profile/photo-panel';
import { signPhoto } from '@/features/profile/photo';
import { SignOutButton } from '@/features/auth/sign-out-button';

export const metadata: Metadata = { title: copy.nav.profile };
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect('/entrar');

  const [{ data: profile }, { data: sports }] = await Promise.all([
    supabase
      .from('profiles')
      .select('display_name, dorsal_number, distrito, travel_km, bio, photo_url')
      .eq('id', auth.user.id)
      .maybeSingle(),
    supabase.from('user_sports').select('sport, level_norm').eq('user_id', auth.user.id),
  ]);
  if (!profile) redirect('/alta');

  const [palabra, photoUrl] = await Promise.all([
    getPalabra(auth.user.id),
    signPhoto(profile.photo_url),
  ]);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="flex items-center gap-4">
        <Avatar url={photoUrl} size="lg" />
        <Bib number={profile.dorsal_number} size="lg" />
        <div>
          <h1 className="font-display text-3xl font-bold leading-tight">{profile.display_name}</h1>
          {/* Positive-framed and factual. Never a red score, never a ranking. */}
          <p className="text-tinta-60">{formatPalabra(palabra)}</p>
        </div>
      </header>

      <PhotoPanel initialPath={profile.photo_url} initialUrl={photoUrl} />

      <section>
        <h2 className="font-display text-xl font-bold">{copy.profile.sports}</h2>
        <ul className="mt-2 flex flex-col gap-1">
          {(sports ?? []).map((s) => (
            <li key={s.sport} className="flex justify-between gap-4">
              <span>{getSport(s.sport).label}</span>
              <span className="text-tinta-60" data-numeric>
                {formatLevel(s.sport, s.level_norm)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="font-display text-xl font-bold">{copy.profile.zone}</h2>
        <p className="mt-1">
          {profile.distrito} · <span data-numeric>{copy.profile.travel(profile.travel_km)}</span>
        </p>
      </section>

      <Link
        href="/mi-dorsal/editar"
        className="tap inline-flex items-center justify-center rounded-[4px] border border-borde bg-linea px-4 font-medium"
      >
        {copy.profile.edit}
      </Link>

      <Link href="/mi-cuenta" className="text-pista underline underline-offset-4">
        {copy.account.title}
      </Link>

      <SignOutButton />
    </div>
  );
}
