import type { Metadata } from 'next';
import Link from 'next/link';
import { copy } from '@/lib/copy/es-ES';

export const metadata: Metadata = { title: copy.closed.title };

/**
 * What every route shows while Dorsal is closed (CLAUDE.md decision 77). It
 * promises nothing about when, because nobody knows yet, and it says the one
 * thing a person with an account will want to know: nothing of theirs is gone.
 */
export default function Closed() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-5">
      <h1 className="font-display text-3xl font-bold">{copy.closed.title}</h1>
      <p className="text-tinta-60">{copy.closed.body}</p>
      <Link href="/legal" className="w-fit text-pista underline underline-offset-4">
        {copy.closed.legalLink}
      </Link>
    </main>
  );
}
