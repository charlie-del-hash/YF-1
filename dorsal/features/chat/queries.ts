import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { MESSAGE_SELECT, toMessage, type ChatMessage, type MessageRow } from './message';

export interface ChatState {
  planId: string;
  canUse: boolean;
  isOpen: boolean;
  isHost: boolean;
  closesAt: string | null;
  messages: ChatMessage[];
}

/**
 * The thread, oldest first.
 *
 * Nothing here filters by membership: `messages_read` does that, and doing it
 * twice would invite the two to disagree. A caller who may not read this thread
 * gets an empty list from the database, not from an `if` in this file.
 */
export async function getChat(planId: string, viewerId: string): Promise<ChatState> {
  const supabase = await createClient();

  const [{ data: rows }, { data: canUse }, { data: isOpen }, { data: closesAt }, { data: plan }] =
    await Promise.all([
      supabase.from('messages').select(MESSAGE_SELECT).eq('plan_id', planId).order('created_at'),
      supabase.rpc('can_use_chat', { p_plan: planId }),
      supabase.rpc('chat_is_open', { p_plan: planId }),
      supabase.rpc('chat_closes_at', { p_plan: planId }),
      supabase.from('plans').select('host_id').eq('id', planId).maybeSingle(),
    ]);

  return {
    planId,
    canUse: canUse === true,
    isOpen: isOpen === true,
    isHost: plan?.host_id === viewerId,
    closesAt: (closesAt as string | null) ?? null,
    messages: ((rows ?? []) as unknown as MessageRow[]).map(toMessage),
  };
}

/** Unread counts for every chat the viewer can use, keyed by plan. */
export async function getUnreadCounts(): Promise<Map<string, number>> {
  const supabase = await createClient();
  const { data } = await supabase.rpc('my_unread_counts');
  const rows = (data ?? []) as { plan_id: string; unread: number }[];
  return new Map(rows.filter((r) => r.unread > 0).map((r) => [r.plan_id, r.unread]));
}
