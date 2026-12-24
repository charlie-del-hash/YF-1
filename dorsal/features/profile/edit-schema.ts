import type { z } from 'zod';
import { onboardingSchema } from '@/features/onboarding/schema';

/**
 * What a person may change about themselves afterwards: what sign-up asked,
 * minus the year of birth — the 18+ gate is not something to revise — and the
 * photo, which has its own panel because the upload is its own step.
 */
export const profileEditSchema = onboardingSchema.pick({
  displayName: true,
  distrito: true,
  travelKm: true,
  gender: true,
  sports: true,
});

export type ProfileEdit = z.infer<typeof profileEditSchema>;
