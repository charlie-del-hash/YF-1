/**
 * Holds the demo to the app, at typecheck time and nowhere else.
 *
 * Every function the demo stands in for has to be here with the app's own
 * signature. Add a query the screens need, or change what one returns, and
 * `pnpm typecheck` points at this file until the demo has caught up — which is
 * the difference between a demo of Dorsal and a demo of Dorsal last month.
 */
import * as backend from './backend';
import * as standIns from './stand-ins';

/** The functions a module exports, minus the ones no screen in the demo reaches. */
type Functions<Module, Unused extends keyof Module = never> = {
  [Name in Exclude<keyof Module, Unused> as Module[Name] extends (...args: never[]) => unknown
    ? Name
    : never]: Module[Name];
};

backend satisfies Functions<typeof import('@/features/plans/queries'), 'getFillMetrics'>;
backend satisfies Functions<typeof import('@/features/plans/actions')>;
backend satisfies Functions<typeof import('@/features/chat/queries')>;
backend satisfies Functions<typeof import('@/features/chat/actions')>;
backend satisfies Functions<typeof import('@/features/reliability/queries')>;
backend satisfies Functions<typeof import('@/features/reliability/actions')>;
backend satisfies Functions<typeof import('@/features/safety/queries')>;
backend satisfies Functions<typeof import('@/features/safety/actions')>;
backend satisfies Functions<typeof import('@/features/profile/actions')>;
backend satisfies Functions<typeof import('@/features/profile/photo')>;
backend satisfies Functions<typeof import('@/features/onboarding/actions'), 'finishOnboarding'>;

standIns satisfies Functions<typeof import('@/components/venue-map')>;
standIns satisfies Functions<typeof import('@/components/venue-map-picker')>;
standIns satisfies Functions<typeof import('@/features/plans/share-button')>;
standIns satisfies Functions<typeof import('@/features/auth/sign-out-button')>;
standIns satisfies Functions<typeof import('@/features/account/account-panel')>;
standIns satisfies Functions<typeof import('@/features/push/push-panel')>;
standIns satisfies Functions<typeof import('@/features/push/forget-device')>;
standIns satisfies Functions<typeof import('@/features/pwa/install-prompt')>;
standIns satisfies Functions<typeof import('@/features/verification/verification-panel')>;
