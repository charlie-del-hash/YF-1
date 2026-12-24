/** The pieces that cannot do in a page what they do in the app. */
import { Button } from '@/components/ui/button';
import { copy } from '@/lib/copy/es-ES';
import { reset } from './backend';
import { nav } from './next';
import { words } from './words';

function startAgain() {
  reset();
  nav.go('/');
}

// A selfie, an install prompt and a permission prompt have nothing to offer here.
export const VerificationPanel = () => <></>;
export const InstallPrompt = () => null;
export const PushPanel = () => null;
export const forgetThisDevice = async () => {};

export const SignOutButton = () => (
  <Button variant="secondary" className="mt-auto self-start" onClick={startAgain}>
    {copy.auth.signOut}
  </Button>
);

export const AccountPanel = () => (
  <section className="painted p-4">
    <h2 className="font-display text-xl font-bold">{words.again.title}</h2>
    <p className="mt-1 text-tinta-60">{words.again.body}</p>
    <Button className="mt-3" onClick={startAgain}>
      {words.again.action}
    </Button>
  </section>
);

/** Shows what the other person would see, which is the part worth showing. */
export const ShareButton = ({ planId }: { planId: string; text: string }) => (
  <div className="flex flex-col gap-1">
    <Button variant="secondary" className="w-full" onClick={() => nav.go(`/p/${planId}`)}>
      {copy.plan.share}
    </Button>
    <p className="text-[15px] text-tinta-60">
      {copy.plan.shareHelp} {words.shareHere}
    </p>
  </div>
);

/** No tiles: the page may not load them, and an invented map would be a lie. */
export const VenueMap = (at: { name: string; lat: number; lng: number; verified: boolean }) => (
  <div>
    <p className="font-medium">{at.name}</p>
    {at.verified ? null : (
      <p className="mt-1 text-[15px] text-aviso">{copy.plan.unverifiedVenue}</p>
    )}
    <a
      href={`https://www.openstreetmap.org/?mlat=${at.lat}&mlon=${at.lng}#map=17/${at.lat}/${at.lng}`}
      target="_blank"
      rel="noreferrer noopener"
      className="mt-1 inline-block text-pista underline underline-offset-4"
    >
      {copy.plan.openInMaps}
    </a>
  </div>
);
export const VenueMapPicker = () => (
  <p className="border border-borde bg-linea p-3 text-tinta-60">{words.map}</p>
);
