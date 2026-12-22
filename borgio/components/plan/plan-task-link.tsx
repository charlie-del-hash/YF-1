import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import type { Messages } from "@/lib/i18n";

/** To the screen where a task is done, or to an official page in a new tab. */
export function PlanTaskLink({ href, label, m, className }: { href: string; label: string; m: Messages; className?: string }) {
  if (href.startsWith("https://")) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {label}
        <ExternalLink aria-hidden className="size-3.5" />
        <span className="sr-only">{m.planView.newTab}</span>
      </a>
    );
  }
  return (
    <Link href={href} className={className}>
      {label}
      <ArrowRight aria-hidden className="size-3.5" />
    </Link>
  );
}
