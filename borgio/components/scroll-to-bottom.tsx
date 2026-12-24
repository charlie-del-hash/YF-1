"use client";

import { useEffect } from "react";

/** Keeps a chat-like view scrolled to the newest message when `token` changes. */
export function ScrollToBottom({ token }: { token: string | number }) {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [token]);
  return null;
}
