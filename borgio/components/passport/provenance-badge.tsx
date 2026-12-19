import { BadgeCheck, Landmark, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Confidence } from "@/lib/passport/fields";

export function ProvenanceBadge({ confidence, label }: { confidence: Confidence; label: string }) {
  if (confidence === "bank_verified")
    return (
      <Badge variant="success">
        <Landmark /> {label}
      </Badge>
    );
  if (confidence === "document_verified")
    return (
      <Badge variant="info">
        <BadgeCheck /> {label}
      </Badge>
    );
  return (
    <Badge variant="outline">
      <UserRound /> {label}
    </Badge>
  );
}
