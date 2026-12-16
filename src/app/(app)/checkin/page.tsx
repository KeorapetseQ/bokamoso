import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CheckinForm } from "./checkin-form";

export const metadata: Metadata = { title: "Check in" };

async function Form() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase
    .from("checkins")
    .select("subject")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(20);
  const recent = [...new Set((data ?? []).map((c) => c.subject))].slice(0, 4);
  return <CheckinForm userId={profile.id} recentSubjects={recent} />;
}

export default function CheckinPage() {
  return (
    <>
      <PageHeader title="Check in" subtitle="Every session counts. Log it and keep the flame alive." />
      <Suspense fallback={<Skeleton className="h-[28rem] rounded-2xl" />}>
        <Form />
      </Suspense>
    </>
  );
}
