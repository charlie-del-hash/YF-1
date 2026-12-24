'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAMED = ['/planes/nuevo', '/mis-planes', '/mi-dorsal', '/admin'];

/** `/planes/nuevo` is its own place, not a corner of the deck. */
function isHere(href: string, pathname: string): boolean {
  const under = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  if (href === '/planes') return under(href) && !NAMED.some(under);
  if (href === '/mi-dorsal') return under(href) || under('/mi-cuenta');
  return under(href);
}

/** The bar at the bottom, which until now never said where you were. */
export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const here = isHere(href, usePathname());
  return (
    <Link
      href={href}
      aria-current={here ? 'page' : undefined}
      className={`tap flex flex-1 items-center justify-center border-t-2 text-[15px] font-medium hover:text-pista ${
        here ? 'border-pista text-pista' : 'border-transparent text-tinta-60'
      }`}
    >
      {children}
    </Link>
  );
}
