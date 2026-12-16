import { cn } from "@/lib/utils";

const TINTS = ["bg-flame", "bg-grape", "bg-mint", "bg-sky", "bg-sun", "bg-flame-2"];

function tintFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return TINTS[Math.abs(h) % TINTS.length];
}

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "?"
  );
}

/** Plain <img> (not next/image) so avatars from any host need no config; lazy and small. */
export function UserAvatar({
  name,
  url,
  id,
  className,
  ring,
}: {
  name: string;
  url?: string | null;
  id?: string;
  className?: string;
  ring?: "done" | "waiting";
}) {
  return (
    <span
      className={cn(
        "relative inline-flex size-10 shrink-0 select-none items-center justify-center overflow-hidden rounded-full text-sm font-bold text-white",
        !url && tintFor(id ?? name),
        ring === "done" && "ring-3 ring-success ring-offset-2 ring-offset-background",
        ring === "waiting" && "ring-2 ring-dashed ring-muted-foreground/40 ring-offset-2 ring-offset-background",
        className,
      )}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        initials(name)
      )}
      <span className="sr-only">{name}</span>
    </span>
  );
}
