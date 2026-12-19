import type { Metadata } from "next";
import { SparklesIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { AiChat } from "./ai-chat";

export const metadata: Metadata = { title: "Ask AI" };

export default function AiPage() {
  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <SparklesIcon className="size-6 text-grape" /> Study buddy
          </span>
        }
        subtitle="Powered by Google Gemini"
      />
      {isGeminiConfigured() ? (
        <AiChat />
      ) : (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
          The AI isn&apos;t set up yet. Add a <code>GEMINI_API_KEY</code> to the environment (see the README).
        </p>
      )}
    </>
  );
}
