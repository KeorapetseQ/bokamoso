import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { ProfileForm } from "@/components/profile-form";
import { Skeleton } from "@/components/ui/skeleton";
import { getProfile } from "@/lib/auth";
import { safeNext } from "@/lib/safe-redirect";

export const metadata: Metadata = { title: "Set up your profile" };

async function Onboarding({ searchParams }: { searchParams: PageProps<"/onboarding">["searchParams"] }) {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const next = safeNext((await searchParams).next, "/squads?welcome=1");
  return <ProfileForm profile={profile} mode="onboarding" next={next} />;
}

export default function OnboardingPage({ searchParams }: PageProps<"/onboarding">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-8 pb-12">
      <Logo className="mb-6" href="/home" />
      <h1 className="text-3xl font-black">Let&apos;s set you up ✨</h1>
      <p className="mt-1 mb-6 text-muted-foreground">
        Pick a daily goal you can hit even on a busy day. Small and steady wins.
      </p>
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <Onboarding searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
