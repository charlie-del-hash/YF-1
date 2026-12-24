"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { decideAction } from "@/features/missions/actions";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";

export function ApprovalButtons({ approvalId, via = "mission_control" }: { approvalId: string; via?: "mission_control" | "chat" }) {
  const { m } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function decideWith(decision: "approved" | "rejected") {
    setError(null);
    start(async () => {
      try {
        const r = await decideAction({ approvalId, decision, via });
        if (!r.ok) setError(r.error === "already_decided" ? m.missionUi.alreadyDecided : m.missionUi.decideError);
        router.refresh();
      } catch {
        setError(m.common.errorNetwork);
      }
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Button size="sm" onClick={() => decideWith("approved")} disabled={pending} data-testid="approve">
          <Check />
          {pending ? m.missionUi.deciding : m.common.approve}
        </Button>
        <Button size="sm" variant="outline" onClick={() => decideWith("rejected")} disabled={pending} data-testid="reject">
          <X />
          {m.common.reject}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
