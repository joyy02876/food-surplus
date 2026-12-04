import { NextResponse } from "next/server";
import { askAgent } from "@/lib/agent";
import { readDB } from "@/lib/store";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (question.length < 2 || question.length > 500) {
    return NextResponse.json(
      { error: "Ask a question between 2 and 500 characters." },
      { status: 400 },
    );
  }

  try {
    const db = await readDB();
    return NextResponse.json({ ok: true, reply: askAgent(db, question) });
  } catch {
    return NextResponse.json({ error: "The agent could not answer right now." }, { status: 500 });
  }
}
