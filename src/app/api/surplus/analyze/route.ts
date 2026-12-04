import { NextResponse } from "next/server";
import { readDB } from "@/lib/store";

function hash(input: string): number {
  let value = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return Math.abs(value);
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("image");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Attach a photo of the remaining food before analysis." },
        { status: 400 },
      );
    }
    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "The upload must be an image file." }, { status: 400 });
    }
    if (file.size > 8 * 1024 * 1024) {
      return NextResponse.json({ error: "Keep the image under 8 MB." }, { status: 400 });
    }

    const db = await readDB();
    const seed = hash(`${file.name}:${file.size}`);
    const dish = db.dishes[seed % db.dishes.length];
    const confidence = 76 + (seed % 17);

    return NextResponse.json({
      proposal: {
        dishId: dish.id,
        dishName: dish.name,
        label: `${dish.name} — prepared food surplus`,
        confidence,
        note: "Demo vision simulation: deterministic, no external model call. Confirm the dish and enter the measured weight — FoodWise never estimates weight from a photo.",
        simulated: true,
      },
    });
  } catch {
    return NextResponse.json({ error: "The analysis could not complete. Try again." }, { status: 500 });
  }
}
