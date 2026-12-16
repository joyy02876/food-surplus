import { requirePageUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { liveModeConfigured, recentAgentLogs } from "@/lib/agent";
import { DemoNote } from "@/components/ui";
import { AssistantChat } from "@/components/assistant-chat";

export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const { hotel, user } = await requirePageUser();
  const db = await getDb();
  const history = recentAgentLogs(db, hotel.id, 10);
  const live = liveModeConfigured();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-700">
          Natural-language operations · {hotel.name}
        </p>
        <h1 className="mt-1.5 font-display text-[30px] font-medium leading-tight tracking-[-0.015em] text-ink">
          AI Assistant
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">
          Ask about demand, surplus, stock, costs, budgets or performance. Answers come from eight server-side tools
          that read {hotel.name}&apos;s own records — and any change is proposed for manager approval, never applied
          silently.
        </p>
      </div>

      <DemoNote>
        {live
          ? "A live AI key is configured on the server: questions are routed to the language model, which can only act by calling the same 8 property-scoped tools. If the model is unreachable, the deterministic tool engine answers instead and says so."
          : "No live AI key is configured, so the deterministic tool engine answers every question using the same 8 property-scoped tools. The tool trace under each answer shows exactly what was called."}
      </DemoNote>

      <AssistantChat
        hotelName={hotel.name}
        userName={user.name}
        liveConfigured={live}
        history={history.map((log) => ({
          id: log.id,
          question: log.question,
          answer: log.answer,
          mode: log.mode,
          tools: log.tools,
          created_at: log.created_at,
          user_name: log.user_name,
        }))}
      />
    </div>
  );
}
