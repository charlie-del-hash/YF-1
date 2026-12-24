import { removeSubscription } from './actions';

/**
 * Stops this browser getting somebody's notifications.
 *
 * A subscription belongs to the browser, not to the session, so signing out
 * left it in place: the next chat message, with its text, still lit up a phone
 * nobody was signed in on — or one somebody else had signed in on since. The
 * row goes first, while there is still a session that owns it.
 *
 * Best effort and on a clock. Whatever happens in here, signing out happens.
 */
export async function forgetThisDevice(timeoutMs = 2_500): Promise<void> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;

  const forget = async () => {
    // Not `ready`: that never settles where no worker was ever registered.
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await removeSubscription(subscription.endpoint).catch(() => {});
    await subscription.unsubscribe();
  };

  await Promise.race([
    forget().catch(() => {}),
    new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
}
