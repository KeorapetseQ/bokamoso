import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeftIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { getSquad } from "@/lib/data/squads";
import { SquadTabs } from "./squad-tabs";

async function Header({ params }: { params: LayoutProps<"/squads/[id]">["params"] }) {
  await requireProfile();
  const { id } = await params;
  const data = await getSquad(id);
  if (!data) notFound();
  return (
    <>
      <header className="mb-2 flex items-center gap-2">
        <Link href="/squads" aria-label="All squads" className="-ml-2 flex size-10 items-center justify-center rounded-full hover:bg-muted">
          <ChevronLeftIcon className="size-6" />
        </Link>
        <span className="text-3xl" aria-hidden>
          {data.squad.emoji}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-black">{data.squad.name}</h1>
          <p className="text-xs font-semibold text-muted-foreground">
            {data.members.length} {data.members.length === 1 ? "member" : "members"}
          </p>
        </div>
      </header>
      <SquadTabs squadId={id} />
    </>
  );
}

export default function SquadLayout({ children, params }: LayoutProps<"/squads/[id]">) {
  return (
    <>
      <Suspense fallback={<Skeleton className="mb-4 h-24 rounded-2xl" />}>
        <Header params={params} />
      </Suspense>
      {children}
    </>
  );
}
