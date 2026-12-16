import { cn } from "@/lib/utils";

/**
 * The streak flame. Lit and flickering when the streak is alive; grey when it's 0;
 * icy blue when today is covered by a freeze.
 */
export function Flame({
  lit = true,
  frozen = false,
  className,
  animate = true,
}: {
  lit?: boolean;
  frozen?: boolean;
  className?: string;
  animate?: boolean;
}) {
  const id = frozen ? "flame-frost" : lit ? "flame-lit" : "flame-out";
  return (
    <svg
      viewBox="0 0 64 80"
      aria-hidden
      className={cn("size-10 drop-shadow-sm", lit && animate && !frozen && "animate-flicker", className)}
    >
      <defs>
        <linearGradient id="flame-lit" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="var(--flame)" />
          <stop offset="100%" stopColor="var(--flame-2)" />
        </linearGradient>
        <linearGradient id="flame-out" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="var(--muted-foreground)" stopOpacity="0.55" />
          <stop offset="100%" stopColor="var(--muted-foreground)" stopOpacity="0.25" />
        </linearGradient>
        <linearGradient id="flame-frost" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="var(--sky)" />
          <stop offset="100%" stopColor="var(--frost)" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M32 2C36 16 52 26 54 46c2 18-10 32-22 32S8 66 10 48c1-10 7-16 10-22 2 6 4 10 8 12-2-14 0-26 4-36z"
      />
      <path
        fill={lit || frozen ? "oklch(0.97 0.06 95)" : "var(--background)"}
        opacity={lit || frozen ? 0.9 : 0.5}
        d="M32 40c3 7 10 11 10 20 0 7-5 12-10 12s-10-5-10-12c0-6 4-9 6-14 1 3 2 5 4 6-1-5-1-8 0-12z"
      />
    </svg>
  );
}

export function StreakCount({
  count,
  lit,
  label,
  size = "md",
}: {
  count: number;
  lit: boolean;
  label?: string;
  size?: "sm" | "md" | "lg";
}) {
  const flame = { sm: "size-6", md: "size-10", lg: "size-24" }[size];
  const text = { sm: "text-base", md: "text-2xl", lg: "text-6xl" }[size];
  return (
    <div className="flex items-center gap-1.5" aria-label={`${count} day streak${label ? `, ${label}` : ""}`}>
      <Flame lit={lit && count > 0} className={flame} />
      <span className={cn("font-black tabular-nums", text, lit && count > 0 ? "text-flame" : "text-muted-foreground")}>
        {count}
      </span>
    </div>
  );
}
