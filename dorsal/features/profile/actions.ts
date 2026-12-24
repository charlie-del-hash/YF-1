'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { copy } from '@/lib/copy/es-ES';
import { profileEditSchema, type ProfileEdit } from './edit-schema';
import { photoPathSchema } from './schema';

/**
 * Setting or clearing your own profile photo.
 *
 * The path is re-checked against the caller's own id here rather than trusted
 * from the client: storage policy already refuses a write outside your own
 * folder, but `profiles.photo_url` is an ordinary column and nothing else would
 * stop someone pointing it at another person's object.
 */
export async function setMyPhoto(
  path: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: copy.errors.notAuthenticated };

  if (path !== null) {
    const parsed = photoPathSchema.safeParse(path);
    if (!parsed.success || !path.startsWith(`${auth.user.id}/`)) {
      return { ok: false, error: copy.onboarding.identity.photoFailed };
    }
  }

  const { error } = await supabase
    .from('profiles')
    .update({ photo_url: path })
    .eq('id', auth.user.id);
  if (error) return { ok: false, error: copy.onboarding.identity.photoFailed };

  // The bytes go too, otherwise "quitar la foto" only hides it. Failure here is
  // not surfaced: the photo is already unreachable from the app, and an orphan
  // object is a cleanup problem rather than something to make the person retry.
  if (path === null) {
    await supabase.storage.from('dorsales').remove([`${auth.user.id}/perfil`]);
  }

  revalidatePath('/mi-dorsal');
  revalidatePath('/planes');
  return { ok: true };
}

/**
 * Changing what sign-up asked. `Podrás cambiarlo luego` was on that screen from
 * the first milestone, with nothing behind it.
 *
 * It goes back through complete_onboarding() because that is one transaction:
 * the sports are a set, and a half-saved set is a deck full of plans at a level
 * the person no longer has. The function needs a year of birth, so it gets the
 * one already on the row and never one from the browser.
 */
export async function updateMyProfile(
  input: ProfileEdit,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = profileEditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: copy.errors.save };

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, error: copy.errors.notAuthenticated };

  const { data: me } = await supabase
    .from('profiles')
    .select('birth_year')
    .eq('id', auth.user.id)
    .maybeSingle();
  if (!me) return { ok: false, error: copy.errors.noProfile };

  const { error } = await supabase.rpc('complete_onboarding', {
    p_display_name: parsed.data.displayName,
    p_birth_year: me.birth_year,
    p_distrito: parsed.data.distrito,
    p_travel_km: parsed.data.travelKm,
    p_gender: parsed.data.gender,
    // Null leaves the photo that is there: the function coalesces it.
    p_photo_url: null,
    p_sports: parsed.data.sports.map((s) => ({ sport: s.sport, level_norm: s.levelNorm })),
  });
  if (error) return { ok: false, error: copy.errors.save };

  revalidatePath('/mi-dorsal');
  revalidatePath('/planes');
  return { ok: true };
}
