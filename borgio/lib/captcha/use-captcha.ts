"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Cloudflare Turnstile for Supabase Auth's CAPTCHA protection (DECISIONS.md D28).
 *
 * Off unless NEXT_PUBLIC_TURNSTILE_SITE_KEY is set: then `getToken()` resolves
 * to undefined and nothing is loaded. When it is set, the widget renders in
 * "execute" mode and stays invisible unless Cloudflare needs an interaction;
 * a fresh single-use token is fetched each time `getToken()` is called, at
 * the moment the person presses the button.
 *
 * Order matters when switching it on: deploy with the site key first, then
 * enable CAPTCHA in Supabase with the secret key. The other way round, every
 * sign-in fails.
 */
type Turnstile = {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  execute(id: string): void;
  reset(id: string): void;
  remove(id: string): void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;

function loadTurnstile(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("no_window"));
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("captcha_load_failed"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export function captchaEnabled(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
}

export function useCaptcha() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const waiting = useRef<{ resolve: (t: string) => void; reject: (e: Error) => void } | null>(null);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    loadTurnstile()
      .then(() => {
        if (cancelled || !container.current || !window.turnstile || widgetId.current) return;
        widgetId.current = window.turnstile.render(container.current, {
          sitekey: siteKey,
          execution: "execute",
          appearance: "interaction-only",
          callback: (token: string) => {
            waiting.current?.resolve(token);
            waiting.current = null;
          },
          "error-callback": () => {
            waiting.current?.reject(new Error("captcha_failed"));
            waiting.current = null;
          },
        });
      })
      .catch(() => {
        // getToken() reports the failure when someone actually tries to sign in.
      });
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey]);

  /** A fresh token, or undefined when CAPTCHA is off. Rejects if the check fails or times out. */
  const getToken = useCallback(async (): Promise<string | undefined> => {
    if (!siteKey) return undefined;
    await loadTurnstile();
    const ts = window.turnstile;
    const id = widgetId.current;
    if (!ts || !id) throw new Error("captcha_not_ready");
    ts.reset(id);
    return new Promise<string>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        if (waiting.current) {
          waiting.current = null;
          reject(new Error("captcha_timeout"));
        }
      }, 30_000);
      waiting.current = {
        resolve: (t) => {
          window.clearTimeout(timer);
          resolve(t);
        },
        reject: (e) => {
          window.clearTimeout(timer);
          reject(e);
        },
      };
      ts.execute(id);
    });
  }, [siteKey]);

  return { enabled: Boolean(siteKey), container, getToken };
}
