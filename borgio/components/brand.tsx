import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/config";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8", className)}>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path
        d="M11 8.5h6.2c3 0 4.8 1.5 4.8 3.9 0 1.6-.9 2.8-2.3 3.3 1.8.4 3 1.8 3 3.7 0 2.7-2 4.1-5.2 4.1H11z"
        className="fill-primary-foreground"
      />
      <circle cx="24.5" cy="8" r="2.5" className="fill-[oklch(0.82_0.14_85)]" />
    </svg>
  );
}

export function BrandName({ className }: { className?: string }) {
  return <span className={cn("text-lg font-semibold tracking-tight", className)}>{APP_NAME}</span>;
}
