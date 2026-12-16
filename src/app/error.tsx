"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const notConfigured = error.message.includes("not configured");
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="text-6xl">{notConfigured ? "🛠️" : "😵‍💫"}</div>
      <h1 className="text-2xl font-black">{notConfigured ? "Almost there!" : "Something went wrong"}</h1>
      <p className="text-muted-foreground">
        {notConfigured
          ? "Bokamoso needs a Supabase project. Copy .env.example to .env.local, add your keys and restart the dev server. See README.md."
          : "Don't worry, your streak is safe. Try again in a moment."}
      </p>
      {!notConfigured && <Button onClick={reset}>Try again</Button>}
    </main>
  );
}
