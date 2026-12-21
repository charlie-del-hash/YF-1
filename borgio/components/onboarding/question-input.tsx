"use client";

import { useState, useTransition } from "react";
import { SendHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { answerOnboarding } from "@/features/onboarding/actions";
import { lookup } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { parseEuroAnswer, parseIntegerAnswer } from "@/lib/i18n/parse";
import type { OnboardingQuestion } from "@/lib/passport/onboarding";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function QuestionInput({ step, question }: { step: number; question: Pick<OnboardingQuestion, "id" | "input" | "required" | "options"> }) {
  const { m } = useI18n();
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(value: unknown, skip = false) {
    setError(null);
    start(async () => {
      try {
        const r = await answerOnboarding({ step, value, skip });
        if (!r.ok) return setError(r.error === "failed" ? m.common.errorGeneric : m.onboarding.invalid);
        setText("");
        if (r.done) router.push("/app");
        else router.refresh();
      } catch {
        setError(m.common.errorNetwork);
      }
    });
  }

  function submitText(e: React.FormEvent) {
    e.preventDefault();
    if (question.input === "text") return submit(text.trim());
    if (question.input === "money") {
      const cents = parseEuroAnswer(text);
      return cents === null ? setError(m.onboarding.invalid) : submit(cents);
    }
    const n = parseIntegerAnswer(text);
    return n === null ? setError(m.onboarding.invalid) : submit(n);
  }

  const label = lookup(m, question.id === "name" ? "onboarding.q.name" : `onboarding.q.${question.id}`);

  return (
    <div className="space-y-2 border-t bg-card p-3" data-testid="onboarding-input">
      {question.input === "choice" || question.input === "boolean" ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
          {(question.input === "boolean" ? ["true", "false"] : (question.options ?? [])).map((opt) => (
            <Button
              key={opt}
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              className="rounded-full"
              onClick={() => submit(question.input === "boolean" ? opt === "true" : opt)}
            >
              {question.input === "boolean" ? (opt === "true" ? m.common.yes : m.common.no) : lookup(m, `options.${opt}`)}
            </Button>
          ))}
        </div>
      ) : question.input === "select" ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = new FormData(e.currentTarget).get("choice");
            if (v) submit(String(v));
          }}
        >
          <select
            name="choice"
            aria-label={label}
            className="h-10 flex-1 rounded-md border border-input bg-card px-3 text-base md:text-sm"
            defaultValue=""
            required
          >
            <option value="" disabled>
              —
            </option>
            {(question.options ?? []).map((opt) => (
              <option key={opt} value={opt}>
                {lookup(m, `options.${opt}`)}
              </option>
            ))}
          </select>
          <Button type="submit" disabled={pending} aria-label={m.onboarding.send}>
            <SendHorizontal />
          </Button>
        </form>
      ) : (
        <form className="flex gap-2" onSubmit={submitText}>
          <Input
            autoFocus
            aria-label={label}
            value={text}
            onChange={(e) => setText(e.target.value)}
            inputMode={question.input === "text" ? "text" : question.input === "money" ? "decimal" : "numeric"}
            autoComplete={question.input === "text" ? "given-name" : "off"}
            placeholder={
              question.input === "text" ? m.onboarding.placeholderName : question.input === "money" ? m.onboarding.placeholderMoney : m.onboarding.placeholderNumber
            }
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "onb-error" : undefined}
          />
          <Button type="submit" disabled={pending || !text.trim()} aria-label={m.onboarding.send}>
            <SendHorizontal />
          </Button>
        </form>
      )}
      {error && (
        <p id="onb-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!question.required && (
        <Button type="button" variant="link" size="sm" className="h-auto p-0" disabled={pending} onClick={() => submit(undefined, true)}>
          {m.onboarding.skip}
        </Button>
      )}
    </div>
  );
}
