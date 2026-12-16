import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNext } from "@/lib/safe-redirect";
import { LoginForm } from "../auth-forms";

export const metadata: Metadata = { title: "Log in" };

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  return <LoginForm next={safeNext(sp.next)} initialError={error} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense>
      <Form searchParams={searchParams} />
    </Suspense>
  );
}
