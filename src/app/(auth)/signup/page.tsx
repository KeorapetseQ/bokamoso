import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNext } from "@/lib/safe-redirect";
import { SignupForm } from "../auth-forms";

export const metadata: Metadata = { title: "Sign up" };

async function Form({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  const sp = await searchParams;
  return <SignupForm next={safeNext(sp.next, "/onboarding")} />;
}

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <Suspense>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}
