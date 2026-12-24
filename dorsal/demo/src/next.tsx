/** As much of Next as the app's screens need in order not to notice. */
import { useSyncExternalStore, type ComponentProps } from 'react';

export class Redirect extends Error {
  constructor(readonly to: string) {
    super('redirect');
  }
}
export class NotFound extends Error {}

let here = '/';
const watching = new Set<() => void>();

export const nav = {
  get path() {
    return here;
  },
  go(to: string) {
    here = to;
    watching.forEach((look) => look());
  },
  watch(look: () => void) {
    watching.add(look);
    return () => void watching.delete(look);
  },
};
/** Without the query: what usePathname() means by a path. */
export const bare = (path: string) => path.split(/[?#]/)[0]!;

const router = {
  push: nav.go,
  replace: nav.go,
  refresh: () => nav.go(here),
};
export const useRouter = () => router;
export const usePathname = () => bare(useSyncExternalStore(nav.watch, () => here));
export const redirect = (to: string): never => {
  throw new Redirect(to);
};
export const notFound = (): never => {
  throw new NotFound();
};

/** next/link. The shell follows every link in one place, so this is an <a>. */
export default function Link({ href, ...props }: ComponentProps<'a'>) {
  return <a href={href} {...props} />;
}
