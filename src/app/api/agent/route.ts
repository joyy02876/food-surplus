import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { runAgent } from "@/lib/agent";
import { fail, readJson, withUser } from "@/lib/api";

export async function POST(request: Request) {
  return withUser(async ({ user, hotel }) => {
    const body = await readJson(request);
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question) return fail("Please type a question for the assistant.");
    if (question.length > 1000) return fail("Questions are limited to 1,000 characters.");
    const db = await getDb();
    const response = await runAgent(db, hotel, { id: user.id, name: user.name }, question);
    return NextResponse.json(response);
  });
}
