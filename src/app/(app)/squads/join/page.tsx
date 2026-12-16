import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { JoinSquadForm } from "../squad-forms";

export const metadata: Metadata = { title: "Join a squad" };

export default function JoinSquadPage() {
  return (
    <>
      <PageHeader title="Join a squad" back="/squads" subtitle="Ask a squadmate for their 8-character code" />
      <JoinSquadForm />
    </>
  );
}
