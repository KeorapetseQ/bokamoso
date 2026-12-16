import { cn } from "@/lib/utils";

type Status = "active" | "complete" | "frozen" | "missed" | "broken" | "pending" | "none";

const STYLE: Record<Status, string> = {
  active: "bg-gradient-to-b from-flame-2 to-flame text-white",
  complete: "bg-gradient-to-b from-flame-2 to-flame text-white",
  frozen: "bg-frost/30 text-sky",
  missed: "bg-muted text-muted-foreground/60",
  broken: "bg-muted text-muted-foreground/60",
  pending: "border-2 border-dashed border-primary/60 text-primary",
  none: "bg-muted/50 text-muted-foreground/40",
};

const LABEL: Record<Status, string> = {
  active: "done",
  complete: "everyone in",
  frozen: "freeze used",
  missed: "missed",
  broken: "missed",
  pending: "today",
  none: "",
};

const ICON: Partial<Record<Status, string>> = { active: "🔥", complete: "🔥", frozen: "❄️" };

/** The last N days as little tiles: flame for done, snowflake for frozen. */
export function DayStrip({ days, className }: { days: { date: string; status: Status }[]; className?: string }) {
  return (
    <ol className={cn("flex justify-between gap-1", className)} aria-label="Recent days">
      {days.map((d) => {
        const weekday = new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en", { weekday: "narrow", timeZone: "UTC" });
        return (
          <li key={d.date} className="flex flex-1 flex-col items-center gap-1">
            <span
              className={cn("flex aspect-square w-full max-w-8 items-center justify-center rounded-lg text-xs", STYLE[d.status])}
              title={`${d.date}${LABEL[d.status] ? `: ${LABEL[d.status]}` : ""}`}
            >
              {ICON[d.status] ?? ""}
              <span className="sr-only">
                {d.date} {LABEL[d.status]}
              </span>
            </span>
            <span className="text-[10px] font-semibold text-muted-foreground">{weekday}</span>
          </li>
        );
      })}
    </ol>
  );
}
