'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { copy } from '@/lib/copy/es-ES';
import { attempt, type ActionOutcome } from '@/lib/actions';
import { useAction } from '@/lib/use-action';
import { createClient } from '@/lib/supabase/client';
import { supabaseConfigured } from '@/lib/supabase/env';
import { formatLongDate, formatTime, madridDateAndTime } from '@/lib/time';
import { SafetyMenu } from '@/features/safety/safety-menu';
import { deleteMessage, markChatRead, pinMessage, sendMessage, unpinMessage } from './actions';
import {
  DELETE_WINDOW_MS, MESSAGE_SELECT, toMessage, type ChatMessage, type MessageRow,
} from './message';

/**
 * The plan thread.
 *
 * Realtime carries new messages, and the thread is read again whenever there
 * could have been a gap: when the feed starts, every time it starts again, and
 * when somebody comes back to the tab. A phone in a pocket drops its socket within a minute, so a
 * chat that only listened would be missing exactly the messages sent while
 * people were on their way.
 *
 * Supabase applies the same RLS policies to Realtime as to a query, so a
 * non-participant is not subscribed to anything — the filter here is for the
 * right thread, not for permission.
 */
export function ChatClient({
  planId,
  viewerId,
  isHost,
  isOpen,
  closesAt,
  initialMessages,
  names,
}: {
  planId: string;
  viewerId: string;
  isHost: boolean;
  isOpen: boolean;
  closesAt: string | null;
  initialMessages: ChatMessage[];
  names: Record<string, { name: string; dorsal: number }>;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const [, run] = useAction();
  const [sending, setSending] = useState(false);
  // Null until mounted: the server's clock and this one would disagree about
  // which messages are still young enough to take back.
  const [now, setNow] = useState<number | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const known = useRef(names);

  const nameOf = useCallback(
    (userId: string | null, fallback: string) => {
      // 0007 keeps the words and drops the author when an account is deleted.
      if (userId === null) return copy.chat.deletedAuthor;
      return userId === viewerId ? copy.chat.you : fallback || (names[userId]?.name ?? '');
    },
    [names, viewerId],
  );

  const refresh = useCallback(async () => {
    // Runs inside listeners, where nothing would catch a throw. A failure
    // leaves what is on the screen, which is the right answer offline.
    try {
      const { data } = await createClient()
        .from('messages')
        .select(MESSAGE_SELECT)
        .eq('plan_id', planId)
        .order('created_at');
      if (data) setMessages((data as unknown as MessageRow[]).map(toMessage));
    } catch {
      /* keep what we have */
    }
  }, [planId]);

  useEffect(() => {
    // The component reference renders this with no project behind it.
    if (!supabaseConfigured()) return;

    const supabase = createClient();
    let live = true;
    let channel: RealtimeChannel | undefined;

    const seen = () => {
      if (document.visibilityState === 'visible') void attempt(() => markChatRead(planId));
    };
    const comeBack = () => {
      if (document.visibilityState !== 'visible') return;
      void refresh();
      seen();
    };

    void (async () => {
      // The join message is built when subscribe() is called and never
      // rebuilt, and the client only has the person's token once it has read
      // it. Without waiting, the channel joins as nobody: it says SUBSCRIBED,
      // and RLS then — correctly — delivers nothing, for ever, in silence.
      try {
        await supabase.realtime.setAuth();
      } catch {
        /* join anyway; refresh() still fills the thread */
      }
      if (!live) return;

      const thread = { schema: 'public', table: 'messages', filter: `plan_id=eq.${planId}` };
      channel = supabase
        .channel(`plan:${planId}`)
        .on('postgres_changes', { event: 'INSERT', ...thread }, (payload) => {
          const message = toMessage(payload.new as MessageRow);
          // Somebody who joined after this page was rendered: the row has no
          // name in it, and the thread does.
          if (message.userId && message.userId !== viewerId && !known.current[message.userId]) {
            void refresh();
          } else {
            setMessages((prev) =>
              prev.some((m) => m.id === message.id) ? prev : [...prev, message],
            );
          }
          if (message.userId !== viewerId) seen();
        })
        // Only pinning updates a message (decision 25).
        .on('postgres_changes', { event: 'UPDATE', ...thread }, (payload) => {
          const row = payload.new as MessageRow;
          setMessages((prev) =>
            prev.map((m) => (m.id === row.id ? { ...m, isPinned: row.is_pinned } : m)),
          );
        })
        // No filter: a deleted row arrives as its id and nothing else, so a
        // filter on plan_id matches none of them, ever. An id from another
        // thread is not in this one and changes nothing.
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (payload) => {
          const gone = (payload.old as { id?: string }).id;
          if (gone) setMessages((prev) => prev.filter((m) => m.id !== gone));
        })
        // SUBSCRIBED only means the join was accepted. The feed behind it
        // starts a moment later — seconds, on a project that was asleep — and
        // says so here. Whatever was written in between is in the thread and
        // was never announced, so this is the moment to read it again.
        .on('system', {}, (payload: { extension?: string; status?: string }) => {
          if (payload.extension === 'postgres_changes' && payload.status === 'ok') void refresh();
        })
        .subscribe();
    })();

    seen();
    document.addEventListener('visibilitychange', comeBack);
    window.addEventListener('online', comeBack);

    return () => {
      live = false;
      document.removeEventListener('visibilitychange', comeBack);
      window.removeEventListener('online', comeBack);
      // removeChannel rejects if the socket already went away; the page is
      // unmounting either way.
      if (channel) void supabase.removeChannel(channel).catch(() => {});
    };
  }, [planId, viewerId, refresh]);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  /** An action on a message: say why it failed, or show that it worked. */
  function act(action: () => Promise<ActionOutcome>, done: (prev: ChatMessage[]) => ChatMessage[]) {
    setError(undefined);
    run(action, (result) => (result.ok ? setMessages(done) : setError(result.error)));
  }

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const pinned = useMemo(() => messages.find((m) => m.isPinned), [messages]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;

    // Emptied now, not when the reply arrives: on a slow connection that wiped
    // whatever had been typed in the meantime. If it does not go, it comes back
    // — unless there is already something newer in its place.
    setDraft('');
    setError(undefined);
    setSending(true);
    const result = await attempt(() => sendMessage(planId, body));
    setSending(false);

    if (!result.ok) {
      setDraft((now) => now || body);
      setError(result.error);
      return;
    }
    // Realtime echoes the insert back; if it is slow, this shows it anyway and
    // the echo is de-duplicated by id.
    if ('id' in result) {
      setMessages((prev) =>
        prev.some((m) => m.id === result.id)
          ? prev
          : [
              ...prev,
              {
                id: result.id,
                userId: viewerId,
                body,
                isPinned: false,
                createdAt: new Date().toISOString(),
                authorName: copy.chat.you,
                authorDorsal: null,
              },
            ],
      );
    }
  }

  let lastDay = '';

  return (
    <div className="flex flex-1 flex-col">
      {pinned ? (
        <div className="mb-3 border-l-4 border-pista bg-linea p-3">
          <p className="font-display text-sm font-bold text-pista">{copy.chat.pinned}</p>
          <p className="mt-1">{pinned.body}</p>
          {isHost ? (
            <Button
              variant="quiet"
              className="mt-1 px-0 text-[15px]"
              onClick={() =>
                act(
                  () => unpinMessage(planId),
                  (prev) => prev.map((m) => ({ ...m, isPinned: false })),
                )
              }
            >
              {copy.chat.unpin}
            </Button>
          ) : null}
        </div>
      ) : null}

      <ul className="flex flex-1 flex-col gap-3">
        {messages.length === 0 ? (
          <li className="painted p-4">
            <p className="font-medium">{copy.chat.emptyTitle}</p>
            <p className="mt-1 text-tinta-60">
              {isHost ? copy.chat.emptyHost : copy.chat.emptyBody}
            </p>
          </li>
        ) : null}

        {messages.map((message) => {
          const day = madridDateAndTime(message.createdAt).date;
          const newDay = day !== lastDay;
          lastDay = day;
          const mine = message.userId === viewerId;

          return (
            <li key={message.id}>
              {newDay ? (
                <p className="my-2 text-center text-[15px] text-tinta-60">
                  {formatLongDate(message.createdAt)}
                </p>
              ) : null}
              <div className={mine ? 'flex flex-col items-end' : 'flex flex-col items-start'}>
                <p className="text-[15px] text-tinta-60">
                  <span className="font-medium">{nameOf(message.userId, message.authorName)}</span>
                  <span className="mx-1">·</span>
                  <time dateTime={message.createdAt} data-numeric>
                    {formatTime(message.createdAt)}
                  </time>
                </p>
                <p
                  className={`max-w-[85%] rounded-[4px] px-3 py-2 ${
                    mine ? 'bg-pista text-linea' : 'border border-borde bg-linea'
                  }`}
                >
                  {message.body}
                </p>
                <span className="flex gap-3">
                  {isHost && !message.isPinned ? (
                    <Button
                      variant="quiet"
                      className="px-0 text-[13px]"
                      onClick={() =>
                        act(
                          () => pinMessage(planId, message.id),
                          // One pin per plan, so pinning this unpins the rest.
                          (prev) => prev.map((m) => ({ ...m, isPinned: m.id === message.id })),
                        )
                      }
                    >
                      {copy.chat.pin}
                    </Button>
                  ) : null}
                  {!mine && message.userId ? (
                    <SafetyMenu
                      userId={message.userId}
                      displayName={nameOf(message.userId, message.authorName)}
                      planId={planId}
                      messageId={message.id}
                    />
                  ) : null}
                  {mine && now !== null && now - Date.parse(message.createdAt) < DELETE_WINDOW_MS ? (
                    <Button
                      variant="quiet"
                      className="px-0 text-[13px]"
                      onClick={() =>
                        act(
                          () => deleteMessage(planId, message.id),
                          (prev) => prev.filter((m) => m.id !== message.id),
                        )
                      }
                    >
                      {copy.chat.delete}
                    </Button>
                  ) : null}
                </span>
              </div>
            </li>
          );
        })}
        {/* The margin is the composer's height. It is sticky, so without one the
            newest message was scrolled to exactly where the composer covers it. */}
        <div ref={bottom} className="scroll-mb-36" />
      </ul>

      {error ? (
        <p role="alert" className="mt-2 text-aviso">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-0 bg-cal pb-2 pt-3">
        {isOpen ? (
          <form onSubmit={send} className="flex gap-2">
            <label className="sr-only" htmlFor="chat-draft">
              {copy.chat.placeholder}
            </label>
            <input
              id="chat-draft"
              className="tap flex-1 rounded-[4px] border border-borde bg-linea px-3 py-2.5 text-[16px]"
              placeholder={copy.chat.placeholder}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={1000}
              autoComplete="off"
            />
            <Button type="submit" disabled={sending || draft.trim().length === 0}>
              {sending ? copy.chat.sending : copy.chat.send}
            </Button>
          </form>
        ) : (
          <p className="rounded-[4px] border border-borde bg-linea px-3 py-2 text-tinta-60">
            {copy.chat.closed}
          </p>
        )}
        <p className="mt-2 text-[15px] text-tinta-60">
          {isOpen && closesAt ? copy.chat.closesAfter : copy.chat.onlyThisPlan}
        </p>
      </div>
    </div>
  );
}
