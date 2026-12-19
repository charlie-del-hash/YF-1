"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import { SendHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { sendChatMessage } from "@/features/chat/actions";
import { useI18n } from "@/lib/i18n/client";
import { SUGGESTED_PROMPTS } from "@/lib/agents/coordinator/intents";
import { Button } from "@/components/ui/button";

export function ChatComposer() {
  const { m, locale } = useI18n();
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [optimistic, addOptimistic] = useOptimistic<string[], string>([], (state, msg) => [...state, msg]);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  function send(value: string) {
    const msg = value.trim();
    if (!msg || pending) return;
    setError(null);
    setText("");
    start(async () => {
      addOptimistic(msg);
      try {
        const r = await sendChatMessage(msg);
        if (!r.ok) {
          setError(r.error === "rate_limited" ? m.chat.rateLimited : m.chat.error);
          setText(msg);
        }
      } catch {
        setError(m.common.errorNetwork);
        setText(msg);
      }
      router.refresh();
      inputRef.current?.focus();
    });
  }

  return (
    <>
      {optimistic.map((msg, i) => (
        <div key={i} className="flex justify-end px-3" aria-hidden>
          <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-chat-out px-3 py-2 text-sm opacity-70 shadow-xs">{msg}</p>
        </div>
      ))}
      <div className="sticky bottom-16 z-20 space-y-2 border-t bg-card/95 p-2 backdrop-blur lg:bottom-0">
        <div className="-mx-2 flex gap-2 overflow-x-auto px-2 pb-1" role="group" aria-label={m.chat.suggestions}>
          {SUGGESTED_PROMPTS[locale].map((p) => (
            <button
              key={p}
              type="button"
              disabled={pending}
              onClick={() => send(p)}
              className="shrink-0 rounded-full border bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-50"
              data-testid="chat-suggestion"
            >
              {p}
            </button>
          ))}
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <label htmlFor="chat-input" className="sr-only">
            {m.chat.placeholder}
          </label>
          <textarea
            id="chat-input"
            ref={inputRef}
            value={text}
            rows={1}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(text);
              }
            }}
            placeholder={m.chat.placeholder}
            className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl border border-input bg-background px-4 py-2 text-base md:text-sm"
            data-testid="chat-input"
          />
          <Button type="submit" size="icon" className="rounded-full" disabled={pending || !text.trim()} aria-label={pending ? m.chat.sending : m.chat.send} data-testid="chat-send">
            <SendHorizontal />
          </Button>
        </form>
        {error && (
          <p role="alert" className="px-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </>
  );
}
