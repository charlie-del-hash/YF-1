'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { copy } from '@/lib/copy/es-ES';
import { forgetThisDevice } from '@/features/push/forget-device';

/** Still a plain form underneath: with no JavaScript it signs out all the same. */
export function SignOutButton() {
  const [leaving, setLeaving] = useState(false);

  return (
    <form
      action="/auth/salir"
      method="post"
      className="mt-auto"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setLeaving(true);
        void forgetThisDevice().finally(() => form.submit());
      }}
    >
      <Button type="submit" variant="secondary" disabled={leaving}>
        {copy.auth.signOut}
      </Button>
    </form>
  );
}
