import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { CreateSquadForm } from "../squad-forms";

export const metadata: Metadata = { title: "New squad" };

export default function NewSquadPage() {
  return (
    <>
      <PageHeader title="New squad" back="/squads" subtitle="2 to 20 people who show up for each other" />
      <CreateSquadForm />
    </>
  );
}
