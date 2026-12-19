"use client";

import { useActionState } from "react";
import { PlayCircle } from "lucide-react";
import { startDemo, type DemoState } from "@/features/demo/actions";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function DemoButton({
  label,
  variant = "default",
  size = "default",
  className,
}: {
  label?: string;
  variant?: "default" | "outline" | "secondary";
  size?: "default" | "sm" | "lg";
  className?: string;
}) {
  const { m } = useI18n();
  const [state, action, pending] = useActionState<DemoState>(startDemo, { status: "idle" });
  return (
    <form action={action} className={cn("flex flex-col gap-1", className)}>
      <Button type="submit" variant={variant} size={size} disabled={pending} data-testid="start-demo">
        <PlayCircle />
        {pending ? m.demo.starting : (label ?? m.demo.start)}
      </Button>
      {state.status === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.code === "rate_limited" ? m.common.errorRateLimited : m.demo.startError}
        </p>
      )}
    </form>
  );
}
