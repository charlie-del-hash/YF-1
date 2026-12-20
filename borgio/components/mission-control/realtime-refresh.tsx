"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";

/**
 * Refreshes the screen when a new audit row arrives for this user — so an
 * approval made in another tab, or in the chat, shows up here too. Realtime
 * applies RLS, so only the user's own rows are ever delivered.
 */
export function RealtimeRefresh({ userId }: { userId: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    let timer: number | undefined;
    const channel = supabase
      .channel(`audit-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit_log", filter: `user_id=eq.${userId}` }, () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => router.refresh(), 300);
      })
      .subscribe();
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, router]);
  return null;
}
