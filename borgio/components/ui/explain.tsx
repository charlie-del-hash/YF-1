import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** A question to tap and read: what a term means, without leaving the screen. Works before the page's scripts load. */
export function Explain({ question, children, className }: { question: string; children: React.ReactNode; className?: string }) {
  return (
    <details className={cn("group/explain text-xs text-muted-foreground", className)}>
      <summary className="inline-flex min-h-6 cursor-pointer list-none items-center gap-1 font-medium underline decoration-dotted underline-offset-4 hover:text-foreground [&::-webkit-details-marker]:hidden">
        {question}
        <ChevronDown aria-hidden className="size-3.5 transition-transform group-open/explain:rotate-180" />
      </summary>
      <p className="pt-1 leading-relaxed">{children}</p>
    </details>
  );
}
