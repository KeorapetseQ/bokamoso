import type { Metadata } from "next";
import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { PageHeader } from "@/components/page-header";
import { ProfileForm } from "@/components/profile-form";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";

export const metadata: Metadata = { title: "Profile" };

async function Settings() {
  const profile = await requireProfile();
  return <ProfileForm profile={profile} mode="settings" />;
}

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="You" />
      <section className="mb-6 flex items-center justify-between rounded-2xl border bg-card p-4">
        <span className="font-bold">Theme</span>
        <ThemeToggle />
      </section>
      <Suspense fallback={<Skeleton className="h-[32rem] rounded-2xl" />}>
        <Settings />
      </Suspense>
      <form action={signOut} className="mt-8">
        <Button variant="ghost" className="w-full text-muted-foreground">
          Log out
        </Button>
      </form>
    </>
  );
}
