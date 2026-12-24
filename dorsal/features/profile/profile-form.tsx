'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import { copy } from '@/lib/copy/es-ES';
import type { GenderDecl } from '@/lib/database.types';
import { useAction } from '@/lib/use-action';
import { bandForNorm, bandsFor, getSport } from '@/lib/levels';
import { DISTRITOS, SPORTS, type SportKey } from '@/lib/sports';
import { updateMyProfile } from './actions';

export interface ProfileFormDefaults {
  displayName: string;
  distrito: string;
  travelKm: number;
  gender: GenderDecl | null;
  /** Level by sport, 1–10. Absent means they do not play it. */
  levels: Partial<Record<SportKey, number>>;
}

const GENDERS = Object.keys(copy.onboarding.identity.genderOptions) as GenderDecl[];

/** One screen, not the four steps again: somebody here came to change one thing. */
export function ProfileForm({ defaults }: { defaults: ProfileFormDefaults }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(defaults.displayName);
  const [distrito, setDistrito] = useState(defaults.distrito);
  const [travelKm, setTravelKm] = useState(defaults.travelKm);
  const [gender, setGender] = useState<GenderDecl | ''>(defaults.gender ?? '');
  const [levels, setLevels] = useState(defaults.levels);
  const [error, setError] = useState<string>();
  const [saving, run] = useAction();

  const mine = SPORTS.filter((s) => s.key in levels);

  function toggle(key: SportKey) {
    setLevels((prev) => {
      const next = { ...prev };
      // Undefined rather than a guess: a level nobody chose is how people end
      // up in the wrong plan, and the form will not save until it is chosen.
      if (key in next) delete next[key];
      else next[key] = undefined;
      return next;
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    const name = displayName.trim();
    if (name.length < 2 || name.length > 40) return setError(copy.onboarding.identity.errors.name);
    if (mine.length === 0) return setError(copy.onboarding.sports.error);

    const sports = mine.map((s) => ({ sport: s.key, levelNorm: levels[s.key] }));
    if (sports.some((s) => s.levelNorm === undefined)) {
      return setError(copy.onboarding.levels.error);
    }

    run(
      () =>
        updateMyProfile({
          displayName: name,
          distrito,
          travelKm,
          gender: gender === '' ? null : gender,
          sports: sports as { sport: SportKey; levelNorm: number }[],
        }),
      (result) => (result.ok ? router.replace('/mi-dorsal') : setError(result.error)),
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-6 pb-4" noValidate>
      <header>
        <h1 className="font-display text-3xl font-bold">{copy.profile.edit}</h1>
        <p className="mt-1 text-tinta-60">{copy.profile.editHelp}</p>
      </header>

      <Field label={copy.onboarding.identity.nameLabel}>
        {(props) => (
          <input
            {...props}
            className={inputClass}
            autoComplete="given-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={40}
          />
        )}
      </Field>

      <fieldset className="flex flex-col gap-3">
        <legend className="font-display text-xl font-bold">{copy.profile.sports}</legend>
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {SPORTS.map((sport) => {
            const on = sport.key in levels;
            return (
              <li key={sport.key}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(sport.key)}
                  className={`tap h-full w-full rounded-[4px] border px-3 py-2 text-left ${
                    on ? 'border-pista bg-pista text-linea' : 'border-borde bg-linea text-tinta'
                  }`}
                >
                  {sport.label}
                </button>
              </li>
            );
          })}
        </ul>
        {mine.map(({ key }) => (
          <Field key={key} label={copy.profile.levelIn(getSport(key).label)}>
            {(props) => (
              <select
                {...props}
                className={inputClass}
                // Stored levels are 1–10 and the bands are sparse, so the one
                // shown is the band it reads as everywhere else.
                value={levels[key] === undefined ? '' : bandForNorm(key, levels[key]).norm}
                onChange={(e) => setLevels((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
              >
                <option value="" disabled>
                  —
                </option>
                {bandsFor(key).map((band) => (
                  <option key={band.norm} value={band.norm}>
                    {band.display}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ))}
      </fieldset>

      <Field label={copy.onboarding.zone.distritoLabel}>
        {(props) => (
          <select
            {...props}
            className={inputClass}
            value={distrito}
            onChange={(e) => setDistrito(e.target.value)}
          >
            {DISTRITOS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field label={copy.onboarding.zone.travelLabel}>
        {(props) => (
          <div className="flex items-center gap-3">
            <input
              {...props}
              type="range"
              min={1}
              max={30}
              value={travelKm}
              onChange={(e) => setTravelKm(Number(e.target.value))}
              className="h-11 w-full accent-[var(--color-pista)]"
            />
            <span className="whitespace-nowrap font-display text-xl font-bold" data-numeric>
              {copy.onboarding.zone.travelValue(travelKm)}
            </span>
          </div>
        )}
      </Field>

      <Field
        label={copy.onboarding.identity.genderLabel}
        help={copy.onboarding.identity.genderHelp}
      >
        {(props) => (
          <select
            {...props}
            className={inputClass}
            value={gender}
            onChange={(e) => setGender(e.target.value as GenderDecl | '')}
          >
            <option value="">—</option>
            {GENDERS.map((key) => (
              <option key={key} value={key}>
                {copy.onboarding.identity.genderOptions[key]}
              </option>
            ))}
          </select>
        )}
      </Field>

      {error ? (
        <p role="alert" className="text-aviso">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-0 mt-auto flex gap-3 bg-cal pb-2 pt-3">
        <Button variant="secondary" onClick={() => router.push('/mi-dorsal')}>
          {copy.common.cancel}
        </Button>
        <Button type="submit" className="flex-1" disabled={saving}>
          {saving ? copy.onboarding.saving : copy.profile.save}
        </Button>
      </div>
    </form>
  );
}
