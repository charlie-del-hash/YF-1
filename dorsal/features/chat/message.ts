/**
 * One message, and the one place a row becomes one.
 *
 * Shared by the server render and by the browser, which reads the thread again
 * for itself after a gap — see chat-client.tsx. RLS decides what either gets.
 */
export interface ChatMessage {
  id: string;
  /** null when the author deleted their account. The message stays. */
  userId: string | null;
  body: string;
  isPinned: boolean;
  createdAt: string;
  authorName: string;
  authorDorsal: number | null;
}

export const MESSAGE_SELECT = `
  id, user_id, body, is_pinned, created_at,
  author:public_profiles!messages_user_id_fkey ( display_name, dorsal_number )
`;

export type MessageRow = {
  id: string;
  user_id: string | null;
  body: string;
  is_pinned: boolean;
  created_at: string;
  /** Absent on a Realtime payload, which carries the row and no joins. */
  author?: { display_name: string; dorsal_number: number } | null;
};

export function toMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    userId: row.user_id,
    body: row.body,
    isPinned: row.is_pinned,
    createdAt: row.created_at,
    // A suspended or blocked author is filtered out of public_profiles but
    // their message may still be readable; it shows without a name rather
    // than crashing the thread.
    authorName: row.author?.display_name ?? '',
    authorDorsal: row.author?.dorsal_number ?? null,
  };
}

/** How long `messages_delete_own` lets you take a message back. Migration 0003. */
export const DELETE_WINDOW_MS = 5 * 60_000;
