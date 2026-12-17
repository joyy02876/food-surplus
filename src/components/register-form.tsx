"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Sparkles, UserPlus } from "lucide-react";
import { sendJson } from "@/lib/client";
import { Eyebrow, buttonClass, inputClass, labelClass } from "@/components/ui";

export function RegisterForm() {
  const router = useRouter();
  const [hotelName, setHotelName] = useState("");
  const [city, setCity] = useState("");
  const [rooms, setRooms] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    const roomsNum = Number(rooms);
    if (!Number.isInteger(roomsNum) || roomsNum < 1 || roomsNum > 5000) {
      setError("Rooms must be a whole number between 1 and 5,000.");
      return;
    }
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    const result = await sendJson("/api/register", {
      hotelName,
      city,
      rooms: roomsNum,
      name,
      email,
      password,
    });
    if (!result.ok) {
      setBusy(false);
      setError(result.error ?? "The workspace could not be created.");
      return;
    }
    const data = result.data as { redirect?: string };
    router.replace(data.redirect ?? "/app/setup");
    router.refresh();
  };

  return (
    <div>
      <Eyebrow>New hotel workspace</Eyebrow>
      <h2 className="mt-2 font-display text-[30px] font-medium leading-tight tracking-[-0.01em] text-ink">
        Create your manager account
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        This creates a brand-new, isolated workspace for your hotel. Next you&apos;ll enter the property profile,
        budgets, suppliers, ingredients, recipes and first service schedule — all in one guided setup.
      </p>

      <form
        className="mt-6 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr]">
          <div>
            <label className={labelClass} htmlFor="reg-hotel">
              Hotel name
            </label>
            <input
              id="reg-hotel"
              className={inputClass}
              value={hotelName}
              onChange={(event) => setHotelName(event.target.value)}
              placeholder="e.g. Palm Court Hotel"
              autoComplete="organization"
              minLength={2}
              maxLength={80}
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="reg-rooms">
              Rooms
            </label>
            <input
              id="reg-rooms"
              type="number"
              min={1}
              max={5000}
              step={1}
              className={inputClass}
              value={rooms}
              onChange={(event) => setRooms(event.target.value)}
              placeholder="120"
              required
            />
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="reg-city">
            City
          </label>
          <input
            id="reg-city"
            className={inputClass}
            value={city}
            onChange={(event) => setCity(event.target.value)}
            placeholder="e.g. Dubai"
            minLength={2}
            maxLength={60}
            required
          />
        </div>
        <div className="border-t border-line pt-4">
          <label className={labelClass} htmlFor="reg-name">
            Your full name (manager)
          </label>
          <input
            id="reg-name"
            className={inputClass}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Sara Al Amin"
            autoComplete="name"
            minLength={2}
            maxLength={80}
            required
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="reg-email">
            Work email
          </label>
          <input
            id="reg-email"
            type="email"
            className={inputClass}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="manager@yourhotel.com"
            autoComplete="username"
            required
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="reg-password">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              className={inputClass}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="reg-confirm">
              Confirm password
            </label>
            <input
              id="reg-confirm"
              type="password"
              className={inputClass}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder="Repeat password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
        </div>
        {error ? (
          <p className="rounded-xl border border-danger/20 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className={`${buttonClass("primary")} w-full`} disabled={busy}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
          {busy ? "Creating your workspace…" : "Create workspace & start setup"}
          {!busy ? <ArrowRight size={15} /> : null}
        </button>
      </form>

      <p className="mt-4 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
        <Sparkles size={13} className="mt-0.5 shrink-0 text-navy-700" />
        Your password is stored as a salted scrypt hash. The new hotel is fully separate from the three demo properties —
        no other account can see its data.
      </p>
    </div>
  );
}
