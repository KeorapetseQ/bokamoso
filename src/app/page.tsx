import Link from "next/link";
import { Flame } from "@/components/flame";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

const FEATURES = [
  { emoji: "🔥", title: "Daily streaks", body: "Check in every day. Two freezes a month for when life happens." },
  { emoji: "👯", title: "Squads", body: "2–20 friends. The squad streak grows only when everyone shows up." },
  { emoji: "📹", title: "Live study rooms", body: "Camera, mic, screen share and a shared Pomodoro timer." },
  { emoji: "🏆", title: "XP & badges", body: "Level up, earn 7-, 30- and 100-day badges, top the weekly board." },
];

/** Fully static: no session read, so it is prerendered and loads instantly. */
export default function Landing() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-5 pt-6 pb-12">
      <header className="flex items-center justify-between">
        <Logo />
        <Link href="/login" className="text-sm font-bold text-muted-foreground hover:text-foreground">
          Log in
        </Link>
      </header>

      <section className="mt-12 flex flex-col items-center text-center">
        <div className="relative">
          <div className="absolute inset-0 -z-10 rounded-full bg-flame/25 blur-3xl" />
          <Flame className="size-28" />
        </div>
        <h1 className="mt-6 text-4xl leading-tight font-black text-balance">
          Study together. <span className="text-primary">Keep the fire going.</span>
        </h1>
        <p className="mt-4 text-lg text-balance text-muted-foreground">
          <em>Bokamoso</em> means &ldquo;the future&rdquo;. Build yours one day at a time, with a squad that
          has your back.
        </p>
        <div className="mt-8 flex w-full flex-col gap-3">
          <Button asChild size="lg" className="h-14 rounded-2xl text-lg font-black shadow-lg shadow-primary/25">
            <Link href="/signup">Start your streak, it&apos;s free</Link>
          </Button>
          <Button asChild variant="ghost" size="lg" className="h-12 rounded-2xl font-bold">
            <Link href="/login">I already have an account</Link>
          </Button>
        </div>
      </section>

      <section className="mt-14 grid grid-cols-2 gap-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="rounded-2xl border bg-card p-4">
            <div className="text-3xl">{f.emoji}</div>
            <h2 className="mt-2 font-black">{f.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
