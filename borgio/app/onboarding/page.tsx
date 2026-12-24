import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { BrandMark } from "@/components/brand";
import { LanguageSwitch } from "@/components/language-switch";
import { QuestionInput } from "@/components/onboarding/question-input";
import { OnboardingReview } from "@/components/onboarding/review";
import { ScrollToBottom } from "@/components/scroll-to-bottom";
import { Progress } from "@/components/ui/progress";
import { getPassport } from "@/features/passport/queries";
import { requireViewer } from "@/lib/auth";
import { fmt, lookup } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { formatFieldValue } from "@/lib/missions/present";
import { ONBOARDING, applicableSteps, nextStep } from "@/lib/passport/onboarding";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.onboarding.title };
}

function Bubble({ side, children }: { side: "in" | "out"; children: React.ReactNode }) {
  return (
    <div className={side === "out" ? "flex justify-end" : "flex items-end gap-2"} data-bubble={side === "out" ? "answer" : "question"}>
      {side === "in" && <AgentAvatar agent="coordinator" size="sm" />}
      <p
        className={
          side === "out"
            ? "max-w-[80%] rounded-2xl rounded-br-sm bg-chat-out px-3 py-2 text-sm shadow-xs"
            : "max-w-[80%] rounded-2xl rounded-bl-sm bg-chat-in px-3 py-2 text-sm shadow-xs"
        }
      >
        {children}
      </p>
    </div>
  );
}

export default async function OnboardingPage() {
  const viewer = await requireViewer("/onboarding");
  if (viewer.onboardingCompleted) redirect("/app");
  const [{ m, locale }, fields] = await Promise.all([getI18n(), getPassport(viewer.id)]);

  const current = nextStep(viewer.onboardingStep, fields);
  const steps = applicableSteps(fields);
  const position = steps.indexOf(current);
  const answered = steps.filter((i) => i < current);
  const q = ONBOARDING[current];

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {q && <ScrollToBottom token={current} />}
      <header className="flex items-center gap-3 bg-chat-header px-4 py-3 text-white">
        <BrandMark className="size-7" />
        <div className="flex-1">
          <h1 className="font-semibold leading-tight">{m.onboarding.title}</h1>
          <p className="text-xs opacity-80">
            {q ? fmt(m.onboarding.progress, { n: position + 1, total: steps.length }) : m.onboarding.reviewStep}
          </p>
        </div>
        <div className="[&_button]:text-white [&_button:hover]:bg-white/10">
          <LanguageSwitch compact />
        </div>
      </header>
      <Progress value={q ? Math.round((position / steps.length) * 100) : 100} className="h-1 rounded-none" aria-hidden />
      <main id="main" className="chat-wallpaper flex flex-1 flex-col">
        <div className={cn("mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 p-4", q ? "justify-end" : "justify-start")} aria-live={q ? "polite" : undefined}>
          {q && <Bubble side="in">{m.onboarding.intro}</Bubble>}
          {/* At the review, the conversation gives way to the answers themselves. */}
          {(q ? answered : []).map((i) => {
            const question = ONBOARDING[i];
            const answer =
              question.id === "name"
                ? viewer.displayName
                : fields[question.id]
                  ? formatFieldValue(question.id, fields[question.id]?.value, m, locale)
                  : null;
            return (
              <div key={question.id} className="space-y-3">
                <Bubble side="in">{lookup(m, question.id === "name" ? "onboarding.q.name" : `onboarding.q.${question.id}`)}</Bubble>
                <Bubble side="out">{answer ?? m.onboarding.skip}</Bubble>
              </div>
            );
          })}
          {q ? (
            <Bubble side="in">{lookup(m, q.id === "name" ? "onboarding.q.name" : `onboarding.q.${q.id}`)}</Bubble>
          ) : (
            <OnboardingReview name={viewer.displayName} fields={fields} m={m} locale={locale} />
          )}
        </div>
      </main>
      {q && (
        <div className="sticky bottom-0 mx-auto w-full max-w-2xl pb-[env(safe-area-inset-bottom)]">
          <QuestionInput key={current} step={current} question={{ id: q.id, input: q.input, required: q.required, options: q.options }} />
        </div>
      )}
    </div>
  );
}
