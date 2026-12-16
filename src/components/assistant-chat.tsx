"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Bot, CheckCircle2, HelpCircle, Loader2, Send, ShieldCheck, Wrench, XCircle } from "lucide-react";
import { sendJson } from "@/lib/client";
import type { AgentResponse } from "@/lib/agent";
import { Badge, buttonClass, cx, inputClass } from "@/components/ui";

const SAMPLES = [
  "How much food should we prepare for tomorrow's breakfast?",
  "Why did we waste so much food yesterday?",
  "Which meals consistently generate the highest surplus?",
  "What ingredients will expire soon?",
  "Are we exceeding our weekly budget?",
  "Which ingredient should we purchase first?",
  "Compare our food efficiency this week with last week.",
];

interface ChatEntry {
  id: number;
  question: string;
  pending?: boolean;
  error?: string;
  response?: AgentResponse;
}

function ToolTrace({ response }: { response: AgentResponse }) {
  if (response.tools.length === 0) {
    return (
      <p className="mt-2.5 text-[11px] text-muted">No tool was called for this answer.</p>
    );
  }
  return (
    <div className="mt-3 space-y-1.5">
      <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
        <Wrench size={11} /> Tool trace · {response.tools.length} call{response.tools.length === 1 ? "" : "s"}
      </p>
      <ul className="space-y-1.5">
        {response.tools.map((tool, index) => (
          <li key={index} className="rounded-lg border border-line bg-paper px-2.5 py-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              {tool.ok ? (
                <CheckCircle2 size={12} className="shrink-0 text-forest-600" />
              ) : (
                <XCircle size={12} className="shrink-0 text-danger" />
              )}
              <code className="rounded bg-navy-950 px-1.5 py-0.5 font-mono text-[10.5px] text-paper">{tool.name}</code>
              <code className="font-mono text-[10.5px] text-muted">{JSON.stringify(tool.args)}</code>
            </div>
            <p className="mt-1 leading-relaxed text-ink-soft">{tool.summary}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AssistantChat({
  hotelName,
  userName,
  liveConfigured,
  history,
}: {
  hotelName: string;
  userName: string;
  liveConfigured: boolean;
  history: Array<{ id: string; question: string; answer: string; mode: string; tools: string; created_at: string; user_name?: string }>;
}) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement | null>(null);

  const ask = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    const id = nextId.current++;
    setEntries((prev) => [...prev, { id, question: text, pending: true }]);
    setQuestion("");
    setBusy(true);
    const result = await sendJson("/api/agent", { question: text });
    setBusy(false);
    setEntries((prev) =>
      prev.map((entry) => {
        if (entry.id !== id) return entry;
        if (!result.ok) return { ...entry, pending: false, error: result.error ?? "The assistant could not answer. Try again." };
        return { ...entry, pending: false, response: result.data as AgentResponse };
      }),
    );
    router.refresh();
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void ask(question);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-paper p-5 shadow-card">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-paper">
            <Bot size={17} />
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg font-medium text-ink">FoodWise assistant for {hotelName}</p>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-soft">
              Ask in plain language. The assistant works only through eight read-mostly tools scoped to your signed-in
              property — it never queries the database freely and never invents prices, stock, guest counts, waste rates
              or savings. Anything that would change a plan is drafted as a proposal for your approval.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {liveConfigured ? (
                <Badge tone="ok">Live AI configured on the server</Badge>
              ) : (
                <Badge tone="sage">Deterministic fallback mode — same tools, no external model</Badge>
              )}
              <span className="text-[11px] text-muted">
                Signed in as {userName} · questions and tool traces are logged for this property only.
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {SAMPLES.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={busy}
              onClick={() => void ask(sample)}
              className="rounded-full border border-line-strong bg-ivory px-3 py-1.5 text-left text-[11px] font-medium text-ink-soft transition-colors hover:border-navy-600 hover:text-navy-700 disabled:opacity-50"
            >
              {sample}
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="mt-4 space-y-2">
          <label className="sr-only" htmlFor="agent-question">
            Ask a question about this hotel&apos;s food operation
          </label>
          <textarea
            id="agent-question"
            className={cx(inputClass, "min-h-[84px] resize-y")}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void ask(question);
              }
            }}
            maxLength={1000}
            placeholder="e.g. Can you optimize tomorrow's breakfast for 180 guests with a AED 2,000 budget?"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-muted">
              Enter sends · Shift+Enter adds a line · {question.length}/1000 characters
            </p>
            <button type="submit" className={buttonClass("primary", "md")} disabled={busy || question.trim().length === 0}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {busy ? "Working…" : "Ask"}
            </button>
          </div>
        </form>
      </div>

      {entries.length > 0 ? (
        <div className="space-y-4">
          {entries.map((entry) => (
            <div key={entry.id} className="space-y-2.5">
              <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-md bg-navy-900 px-4 py-2.5 text-sm text-paper">
                {entry.question}
              </div>
              {entry.pending ? (
                <div className="flex items-center gap-2 rounded-2xl border border-line bg-paper px-4 py-3 text-xs text-ink-soft">
                  <Loader2 size={14} className="animate-spin text-navy-700" /> Running the property-scoped tools…
                </div>
              ) : entry.error ? (
                <p className="rounded-2xl border border-danger/20 bg-danger-soft px-4 py-3 text-xs leading-relaxed text-danger" role="alert">
                  {entry.error}
                </p>
              ) : entry.response ? (
                <div className="rounded-2xl rounded-bl-md border border-line bg-paper px-4 py-3.5 shadow-card">
                  <div className="flex flex-wrap items-center gap-2">
                    {entry.response.mode === "live-ai" ? (
                      <Badge tone="ok">Live AI</Badge>
                    ) : (
                      <Badge tone="sage">Deterministic fallback — same tools</Badge>
                    )}
                    {entry.response.needsClarification ? (
                      <Badge tone="amber">
                        <HelpCircle size={11} /> Needs clarification
                      </Badge>
                    ) : null}
                    {entry.response.proposalId ? (
                      <Badge tone="navy">
                        <ShieldCheck size={11} /> Proposal drafted
                      </Badge>
                    ) : null}
                  </div>
                  {entry.response.caveat ? (
                    <p className="mt-2 rounded-xl bg-amber-soft px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
                      {entry.response.caveat}
                    </p>
                  ) : null}
                  <div className="mt-2.5 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{entry.response.answer}</div>
                  <ToolTrace response={entry.response} />
                  {entry.response.proposalId ? (
                    <Link
                      href="/app/planning#proposals"
                      className={`${buttonClass("secondary", "sm")} mt-3`}
                    >
                      Review &amp; approve the proposal <ArrowUpRight size={12} />
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-line-strong bg-paper/60 px-5 py-6 text-center">
          <p className="text-sm font-medium text-ink">Ask a question above, or start from one of the examples.</p>
          <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-ink-soft">
            Every answer is built from live tool calls against {hotelName}&apos;s own data. If a question is ambiguous,
            the assistant asks for the missing detail instead of guessing.
          </p>
        </div>
      )}

      <div className="rounded-2xl border border-line bg-paper p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Recent assistant activity</p>
        <h2 className="mt-1 font-display text-lg font-medium text-ink">Questions logged for {hotelName}</h2>
        {history.length === 0 ? (
          <p className="mt-3 text-xs text-muted">No assistant questions logged yet for this property.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {history.map((log) => (
              <li key={log.id} className="py-3 first:pt-0 last:pb-0">
                <details>
                  <summary className="cursor-pointer text-xs font-medium text-ink">
                    {log.question}
                    <span className="ml-2 text-[10.5px] font-normal text-muted">
                      {log.mode === "live-ai" ? "live AI" : "fallback"} · {log.created_at.slice(0, 10)} ·{" "}
                      {log.tools === "[]" || !log.tools ? "no tools" : formatTools(log.tools)}
                    </span>
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap rounded-xl bg-ivory px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">{log.answer}</p>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function formatTools(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as Array<{ name?: string }> | string[];
    if (!Array.isArray(parsed)) return raw;
    const names = parsed.map((item) => (typeof item === "string" ? item : item?.name ?? "")).filter(Boolean);
    return names.length > 0 ? names.join(", ") : raw;
  } catch {
    return raw;
  }
}
