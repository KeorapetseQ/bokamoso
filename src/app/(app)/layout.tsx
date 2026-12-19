import { Suspense } from "react";
import { BottomNav, BottomNavView } from "@/components/bottom-nav";
import { MeetCallAlerts } from "@/components/meet-call-alerts";

/** Shell for signed-in pages. Static, so it is in the prerendered shell; pages stream their data. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-4 pb-nav">{children}</main>
      <MeetCallAlerts />
      <Suspense fallback={<BottomNavView pathname={null} />}>
        <BottomNav />
      </Suspense>
    </>
  );
}
