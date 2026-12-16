import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { JoinSquadForm } from "@/app/(app)/squads/squad-forms";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "You're invited" };

async function Invite({ params }: { params: PageProps<"/join/[code]">["params"] }) {
  const { code } = await params;
  const supabase = await createClient();
  const [{ data: preview }, profile] = await Promise.all([
    supabase.rpc("get_squad_preview", { p_code: code }),
    getProfile(),
  ]);
  const squad = preview?.[0];
  const here = `/join/${encodeURIComponent(code)}`;

  if (profile && !profile.onboarded) redirect(`/onboarding?next=${encodeURIComponent(here)}`);

  if (!squad) {
    return (
      <div className="text-center">
        <div className="text-6xl">🤔</div>
        <h1 className="mt-4 text-2xl font-black">That invite doesn&apos;t work</h1>
        <p className="mt-2 text-muted-foreground">The code may have been changed. Ask your friend for a fresh link.</p>
        <Button asChild className="mt-6" variant="secondary">
          <Link href="/home">Go home</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="text-center">
      <div className="mx-auto flex size-24 animate-pop items-center justify-center rounded-3xl bg-secondary text-6xl">
        {squad.emoji}
      </div>
      <p className="mt-6 font-semibold text-muted-foreground">You&apos;re invited to join</p>
      <h1 className="text-3xl font-black">{squad.name}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {squad.member_count} {squad.member_count === 1 ? "member" : "members"} · {20 - squad.member_count} spots left
      </p>
      <div className="mt-8 text-left">
        {profile ? (
          <JoinSquadForm defaultCode={code} />
        ) : (
          <div className="flex flex-col gap-3">
            <Button asChild size="lg" className="h-12 rounded-xl text-base font-bold">
              <Link href={`/signup?next=${encodeURIComponent(here)}`}>Sign up to join</Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="h-12 rounded-xl font-bold">
              <Link href={`/login?next=${encodeURIComponent(here)}`}>I have an account</Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center px-5 pt-10 pb-12">
      <Logo className="mb-10" />
      <div className="w-full">
        <Suspense fallback={<Skeleton className="h-80 rounded-3xl" />}>
          <Invite params={params} />
        </Suspense>
      </div>
    </main>
  );
}
