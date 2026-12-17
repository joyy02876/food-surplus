import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createSession, hashPassword } from "@/lib/auth";
import { fail, readJson } from "@/lib/api";
import { getDb } from "@/lib/db";
import { pushSnapshot } from "@/lib/state-sync";
import { recordActivity } from "@/lib/proposals";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const hotelName = typeof body.hotelName === "string" ? body.hotelName.trim().replace(/\s+/g, " ").slice(0, 80) : "";
    const city = typeof body.city === "string" ? body.city.trim().replace(/\s+/g, " ").slice(0, 60) : "";
    const roomsRaw = body.rooms;
    const rooms = typeof roomsRaw === "number" ? roomsRaw : typeof roomsRaw === "string" && roomsRaw.trim() !== "" ? Number(roomsRaw) : NaN;
    const managerName = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ").slice(0, 80) : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 200) : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (hotelName.length < 2) return fail("Enter your hotel's name (at least 2 characters).");
    if (city.length < 2) return fail("Enter the city where the hotel is located.");
    if (!Number.isInteger(rooms) || rooms < 1 || rooms > 5000) return fail("Rooms must be a whole number between 1 and 5,000.");
    if (managerName.length < 2) return fail("Enter your full name as the hotel manager.");
    if (!EMAIL_RE.test(email)) return fail("Enter a valid work email address.");
    if (password.length < 8) return fail("Choose a password with at least 8 characters.");
    if (password.length > 200) return fail("Password is too long.");

    const db = await getDb();
    const existing = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(email);
    if (existing) return fail("An account with this email already exists. Sign in instead.", 409);

    const hotelId = `h-custom-${crypto.randomUUID().slice(0, 8)}`;
    const userId = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const salt = crypto.randomBytes(16).toString("hex");
    const dailyBudget = 5000;

    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        "INSERT INTO hotels (id, name, city, rooms, scenario_key, scenario_title, scenario_note, daily_budget, weekly_budget, buffer_pct) VALUES (?, ?, ?, ?, 'custom', ?, ?, ?, ?, 0.06)",
      ).run(
        hotelId,
        hotelName,
        city,
        rooms,
        "New workspace",
        "Custom workspace created by its manager. Figures are computed from the details entered in Hotel setup.",
        dailyBudget,
        dailyBudget * 7,
      );
      db.prepare("INSERT INTO users (id, hotel_id, email, name, role, password_hash, password_salt) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        userId,
        hotelId,
        email,
        managerName,
        "General Manager",
        hashPassword(password, salt),
        salt,
      );
      recordActivity(db, hotelId, "settings", `${managerName} created the ${hotelName} workspace and signed in as General Manager.`);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    await createSession(userId);
    await pushSnapshot(db);
    return NextResponse.json({ ok: true, redirect: "/app/setup", hotel: { id: hotelId, name: hotelName, city, rooms } });
  } catch (error) {
    console.error("[api/register] failed:", error instanceof Error ? error.message : "unknown error");
    return fail("The workspace could not be created. Please try again.", 500);
  }
}
