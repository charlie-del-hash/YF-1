import { describe, expect, it } from 'vitest';
import { CLOSED_PATH, reachableWhileClosed } from './closed';

describe('while Dorsal is closed', () => {
  it('keeps the notice and the legal pages reachable', () => {
    expect(reachableWhileClosed(CLOSED_PATH)).toBe(true);
    expect(reachableWhileClosed('/legal')).toBe(true);
    expect(reachableWhileClosed('/legal/privacidad')).toBe(true);
  });

  it('closes sign-in, the authed shell, share links and the admin', () => {
    for (const path of [
      '/',
      '/entrar',
      '/auth/callback',
      '/alta',
      '/planes',
      '/planes/nuevo',
      '/mis-planes',
      '/mi-cuenta',
      '/p/00000000-0000-4000-8000-000000000000',
      '/admin',
      '/kit',
    ]) {
      expect(reachableWhileClosed(path), path).toBe(false);
    }
  });

  it('matches whole segments, not prefixes of words', () => {
    expect(reachableWhileClosed('/legalese')).toBe(false);
    expect(reachableWhileClosed('/cerradox')).toBe(false);
  });
});
