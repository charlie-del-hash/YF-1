import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { copy } from '@/lib/copy/es-ES';
import { createClient } from '@/lib/supabase/server';
import { ProfileForm } from '@/features/profile/profile-form';

export const metadata: Metadata = { title: copy.profile.edit };
export const dynamic = 'force-dynamic';

export default async function EditProfilePage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect('/entrar');

  const [{ data: profile }, { data: sports }] = await Promise.all([
    supabase
      .from('profiles')
      .select('display_name, distrito, travel_km, gender')
      .eq('id', auth.user.id)
      .maybeSingle(),
    supabase.from('user_sports').select('sport, level_norm').eq('user_id', auth.user.id),
  ]);
  if (!profile) redirect('/alta');

  return (
    <ProfileForm
      defaults={{
        displayName: profile.display_name,
        distrito: profile.distrito,
        travelKm: profile.travel_km,
        gender: profile.gender,
        levels: Object.fromEntries((sports ?? []).map((s) => [s.sport, s.level_norm])),
      }}
    />
  );
}
