"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Send, Terminal } from "lucide-react";
import { Badge, buttonClass, cx, inputClass } from "@/components/ui";
import { sendJson } from "@/lib/client";

interface TraceItem {
  tool: string;
  detail: string;
}

interface AgentReply {
  kind: string;
  answer: string[];
  confidence?: number;
  trace: TraceItem[];
  actions: Array<{ label: string; href: string }>;
}

const SUGGESTIONS = [
  "How much rice should we prepare tonight?",
  "What should we do with yesterday's vegetable surplus?",
  "Which dishes keep producing waste?",
  "How much have we saved?",
];

export function AgentConsole({ className }: { className?: string }) {
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<AgentReply | null>(null);
  const [asked, setAsked] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState(false);

  async function ask(value: string) {
    const trimmed = value.trim();
    if (trimmed.length < 2 || loading) return;
    setLoading(true);
    setError(null);
    setReply(null);
    setShowTrace(false);
    const result = await sendJson("/api/agent", { question: trimmed });
    setLoading(false);
    if (!result.ok) {
      setError(result.error ?? "The agent could not answer.");
      return;
    }
    setAsked(trimmed);
    setReply((result.data as { reply: AgentReply }).reply);
    setQuestion("");
  }

  return (
    <div className={cx("rounded-2xl border border-line bg-paper shadow-card", className)}>
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
            Ask FoodWise
          </p>
          <h3 className="mt-1 font-display text-lg font-medium text-ink">
            The agent that reads tonight&apos;s operations
          </h3>
        </div>
        <Badge tone="outline">Tool-using demo agent</Badge>
      </div>

      <div className="space-y-4 px-5 py-4">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            ask(question);
          }}
          className="flex gap-2"
        >
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="e.g. How much saffron rice should we prepare tonight?"
            className={inputClass}
            aria-label="Ask the FoodWise agent"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length < 2}
            className={buttonClass("primary", "md")}
          >
            {loading ? "Thinking…" : <Send size={14} />}
            <span className="sr-only">Ask</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              onClick={() => ask(suggestion)}
              disabled={loading}
              className="rounded-full border border-line bg-ivory px-2.5 py-1 text-[11px] text-ink-soft transition hover:border-forest-600/30 hover:bg-sage-50 disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>

        {error ? (
          <p className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </p>
        ) : null}

        {loading ? (
          <div className="flex items-center gap-2 rounded-xl border border-line bg-ivory/60 px-4 py-3 text-xs text-muted">
            <span className="flex gap-1">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-forest-600" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-forest-600 [animation-delay:120ms]" />
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-forest-600 [animation-delay:240ms]" />
            </span>
            Reading reservations, historical consumption and surplus records…
          </div>
        ) : null}

        {reply && !loading ? (
          <div className="rounded-xl border border-line bg-ivory/50 p-4">
            <p className="text-[11px] font-medium text-muted">
              You asked: <span className="text-ink-soft">&ldquo;{asked}&rdquo;</span>
            </p>
            <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-soft">
              {reply.answer.map((paragraph) => (
                <p key={paragraph.slice(0, 32)}>{paragraph}</p>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {typeof reply.confidence === "number" ? (
                <Badge tone="sage">Confidence {reply.confidence}%</Badge>
              ) : null}
              {reply.actions.map((action) => (
                <Link
                  key={action.href + action.label}
                  href={action.href}
                  className="rounded-full border border-forest-800/15 bg-forest-800/10 px-2.5 py-1 text-[11px] font-medium text-forest-800 transition hover:bg-forest-800/15"
                >
                  {action.label}
                </Link>
              ))}
            </div>

            <button
              onClick={() => setShowTrace((value) => !value)}
              className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted hover:text-ink-soft"
            >
              <Terminal size={12} />
              Tool activity ({reply.trace.length})
              <ChevronDown
                size={12}
                className={cx("transition-transform", showTrace ? "rotate-180" : "")}
              />
            </button>
            {showTrace ? (
              <ol className="mt-2 space-y-1.5 border-t border-line pt-2.5">
                {reply.trace.map((item, index) => (
                  <li key={`${item.tool}-${index}`} className="text-[11px] leading-relaxed">
                    <span className="font-mono font-medium text-forest-700">{item.tool}</span>
                    <span className="mx-1.5 text-sage-300">→</span>
                    <span className="text-ink-soft">{item.detail}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        ) : null}

        <p className="text-[11px] leading-relaxed text-muted">
          Demo reasoning: deterministic over the demo database — no external model call, no invented
          numbers. The agent proposes; a person approves every operational change.
        </p>
      </div>
    </div>
  );
}
