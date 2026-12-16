import Link from "next/link";
import { Flame } from "@/components/flame";
import { cn } from "@/lib/utils";

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-1.5 font-black tracking-tight", className)}>
      <Flame className="size-7" animate={false} />
      <span className="text-xl">
        boka<span className="text-primary">moso</span>
      </span>
    </Link>
  );
}
