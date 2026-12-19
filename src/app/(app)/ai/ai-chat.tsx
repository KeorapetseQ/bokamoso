"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUpIcon, FileTextIcon, Loader2Icon, PaperclipIcon, RotateCcwIcon, SparklesIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AI_ACCEPT,
  AI_MAX_FILE_MB,
  AI_MAX_FILES_PER_MESSAGE,
  AI_MAX_HISTORY,
  AI_MAX_TEXT,
  type AiFileRef,
  type AiMessage,
  aiMimeType,
} from "@/lib/ai/shared";
import { getBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { attachAiUpload, createAiUpload } from "./actions";

/** Chats stay on this device only. */
const storageKey = (userId: string) => `bokamoso:ai-chat:${userId}`;
const KEEP_MESSAGES = 60;

const SUGGESTIONS = [
  "Quiz me on the notes I upload, one question at a time",
  "Explain this topic like I'm new to it",
  "Make me a 7-day study plan for my exam",
  "Summarise this PDF into key points",
];

interface PendingFile {
  id: string;
  name: string;
  status: "uploading" | "ready" | "error";
  ref?: AiFileRef;
}

const newId = () => crypto.randomUUID();

async function uploadFile(file: File): Promise<AiFileRef> {
  const ticket = await createAiUpload({ name: file.name, type: file.type, size: file.size });
  if ("error" in ticket) throw new Error(ticket.error);
  const { error } = await getBrowserClient()
    .storage.from("ai-uploads")
    .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: ticket.mimeType });
  if (error) throw new Error("The upload failed. Check your connection and try again.");
  const res = await attachAiUpload({ path: ticket.path, name: file.name, mimeType: ticket.mimeType });
  if ("error" in res) throw new Error(res.error);
  return res.file;
}

function FileChip({ name, status, onRemove }: { name: string; status?: PendingFile["status"]; onRemove?: () => void }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-bold",
        status === "error" && "border-destructive text-destructive",
      )}
    >
      {status === "uploading" ? <Loader2Icon className="size-3.5 animate-spin" /> : <FileTextIcon className="size-3.5" />}
      <span className="truncate">{name}</span>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${name}`} className="text-muted-foreground">
          <XIcon className="size-3.5" />
        </button>
      )}
    </span>
  );
}

export function AiChat() {
  const [userId, setUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  // Load this user's saved chat.
  useEffect(() => {
    getBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        const id = data.session?.user.id ?? null;
        setUserId(id);
        if (!id) return;
        try {
          setMessages(JSON.parse(localStorage.getItem(storageKey(id)) ?? "[]"));
        } catch {
          /* corrupted: start fresh */
        }
      });
  }, []);

  useEffect(() => {
    if (userId && !busy) localStorage.setItem(storageKey(userId), JSON.stringify(messages.slice(-KEEP_MESSAGES)));
  }, [messages, userId, busy]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const room = AI_MAX_FILES_PER_MESSAGE - files.length;
    if (list.length > room) toast.error(`You can attach up to ${AI_MAX_FILES_PER_MESSAGE} files per message.`);
    for (const file of Array.from(list).slice(0, Math.max(room, 0))) {
      if (!aiMimeType(file.name, file.type)) {
        toast.error(`${file.name}: that file type isn't supported. Try a PDF, image, text or audio file.`);
        continue;
      }
      if (file.size > AI_MAX_FILE_MB * 1024 * 1024) {
        toast.error(`${file.name} is over ${AI_MAX_FILE_MB} MB.`);
        continue;
      }
      const id = newId();
      setFiles((f) => [...f, { id, name: file.name, status: "uploading" }]);
      uploadFile(file)
        .then((ref) => setFiles((f) => f.map((p) => (p.id === id ? { ...p, status: "ready", ref } : p))))
        .catch((e: Error) => {
          toast.error(e.message);
          setFiles((f) => f.map((p) => (p.id === id ? { ...p, status: "error" } : p)));
        });
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  async function send(text: string) {
    const ready = files.filter((f) => f.status === "ready" && f.ref).map((f) => f.ref!);
    if (busy || (!text.trim() && !ready.length)) return;
    if (files.some((f) => f.status === "uploading")) return void toast("Wait for your files to finish uploading.");

    const question: AiMessage = {
      id: newId(),
      role: "user",
      text: text.trim() || "Please look at this.",
      files: ready.length ? ready : undefined,
    };
    const answer: AiMessage = { id: newId(), role: "model", text: "" };
    const history = [...messages.filter((m) => m.text || m.files), question].slice(-AI_MAX_HISTORY);
    // Gemini expects the conversation to start with the user.
    while (history.length > 1 && history[0].role !== "user") history.shift();

    setMessages((m) => [...m, question, answer]);
    setInput("");
    setFiles([]);
    setBusy(true);

    const update = (t: string) => setMessages((m) => m.map((x) => (x.id === answer.id ? { ...x, text: t } : x)));
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history.map(({ role, text, files }) => ({ role, text, files })) }),
      });
      if (!res.ok || !res.body) throw new Error((await res.text()) || "Gemini couldn't answer right now.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        update(acc);
      }
      if (!acc.trim()) update("_Gemini didn't reply. Please try rephrasing._");
    } catch (e) {
      update(`⚠️ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    setMessages([]);
    if (userId) localStorage.removeItem(storageKey(userId));
  }

  return (
    <div className="flex flex-col gap-3">
      {messages.length === 0 ? (
        <section className="rounded-3xl bg-gradient-to-br from-grape to-sky p-5 text-white">
          <SparklesIcon className="size-7" />
          <p className="mt-2 text-lg font-black">Your AI study buddy</p>
          <p className="mt-1 text-sm text-white/90">
            Ask anything, or attach notes, slides, past papers or a photo of your homework (PDF, images, text, audio; up to{" "}
            {AI_MAX_FILE_MB} MB each).
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => setInput(s)}
                className="rounded-2xl bg-white/15 px-3 py-2 text-left text-sm font-bold hover:bg-white/25"
              >
                {s}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div className="flex justify-end">
          <button onClick={clear} disabled={busy} className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground">
            <RotateCcwIcon className="size-3.5" /> New chat
          </button>
        </div>
      )}

      <ol className="flex flex-col gap-3" aria-live="polite">
        {messages.map((m) => (
          <li key={m.id} className={cn("flex flex-col gap-1.5", m.role === "user" ? "items-end" : "items-start")}>
            {m.files?.length ? (
              <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
                {m.files.map((f) => (
                  <FileChip key={f.uri} name={f.name} />
                ))}
              </div>
            ) : null}
            <div
              data-role={m.role}
              className={cn(
                "max-w-[85%] rounded-3xl px-4 py-2.5 text-[15px] leading-relaxed",
                m.role === "user" ? "rounded-br-lg bg-primary text-primary-foreground" : "rounded-bl-lg border bg-card",
              )}
            >
              {m.role === "user" ? (
                <p className="whitespace-pre-wrap">{m.text}</p>
              ) : m.text ? (
                <div className="ai-markdown">
                  <Markdown remarkPlugins={[remarkGfm]}>{m.text}</Markdown>
                </div>
              ) : (
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <Loader2Icon className="size-4 animate-spin" /> Thinking…
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div ref={bottom} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] mt-2 rounded-3xl border bg-card/95 p-2 shadow-lg backdrop-blur"
      >
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1 pb-2">
            {files.map((f) => (
              <FileChip
                key={f.id}
                name={f.name}
                status={f.status}
                onRemove={() => setFiles((all) => all.filter((x) => x.id !== f.id))}
              />
            ))}
          </div>
        )}
        <div className="flex items-end gap-1.5">
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={AI_ACCEPT}
            className="hidden"
            aria-label="Attach files"
            onChange={(e) => addFiles(e.target.files)}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 rounded-full"
            aria-label="Attach a file"
            onClick={() => fileInput.current?.click()}
          >
            <PaperclipIcon />
          </Button>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, AI_MAX_TEXT))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            placeholder="Ask your study buddy…"
            aria-label="Message"
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-1 py-2 text-base outline-none field-sizing-content"
          />
          <Button
            type="submit"
            size="icon"
            aria-label="Send"
            disabled={busy || (!input.trim() && !files.some((f) => f.status === "ready"))}
            className="shrink-0 rounded-full"
          >
            {busy ? <Loader2Icon className="animate-spin" /> : <ArrowUpIcon />}
          </Button>
        </div>
      </form>
      <p className="text-center text-[11px] text-muted-foreground">
        Gemini can make mistakes, so double-check important facts. Chats are saved on this device only.
      </p>
    </div>
  );
}
