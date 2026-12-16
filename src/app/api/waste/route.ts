import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { recordWaste } from "@/lib/waste";
import { fail, readJson, withUser } from "@/lib/api";

export async function POST(request: Request) {
  return withUser(async ({ user, hotel }) => {
    const body = await readJson(request);
    const db = await getDb();
    const result = recordWaste(db, hotel, user.id, {
      date: body.date,
      mealType: body.mealType,
      recipeId: body.recipeId,
      produced: body.produced,
      consumed: body.consumed,
      discarded: body.discarded,
      note: body.note,
    });
    if (!result.ok) return fail(result.error, 400);
    return NextResponse.json(result);
  });
}
