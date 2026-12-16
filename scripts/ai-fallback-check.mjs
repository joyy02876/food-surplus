// Verifies the "AI key configured but provider unreachable" fallback and that the key never leaks to the browser.
// Usage: start the app against a dead AI endpoint, e.g.
//   AI_API_KEY=sk-test-invalid npx next start -p 3101   (after npm run build)
//   node scripts/ai-fallback-check.mjs
const BASE = process.env.BASE || "http://localhost:3101";
const KEY = "sk-test-invalid-acceptance-key";
let pass = 0, fail = 0;
const check = (n, c, d = "") => { if (c) { pass++; console.log("PASS [10-ai] " + n); } else { fail++; console.log("FAIL [10-ai] " + n + " :: " + d); } };
const health = await fetch(BASE + "/api/health").then(r => r.json());
check("health reports live AI configured when a key is present", health.aiMode === "live-ai-configured" && health.ok === true, JSON.stringify(health));
check("health response never contains the key", !JSON.stringify(health).includes(KEY));
const lr = await fetch(BASE + "/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "manager@alnoor.foodwise.demo", password: "alnoor-demo" }) });
const cookie = "fw_session=" + lr.headers.getSetCookie().join(";").match(/fw_session=([^;]+)/)[1];
const t0 = Date.now();
const ar = await fetch(BASE + "/api/agent", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ question: "How much food should we prepare for tomorrow's breakfast?" }) });
const ms = Date.now() - t0;
const body = await ar.json();
check("agent answers with HTTP 200 when the configured AI provider is unreachable", ar.status === 200 && body.answer?.length > 50, `status=${ar.status}`);
check("unreachable provider falls back to the deterministic tool engine and says so", body.mode === "fallback" && typeof body.caveat === "string" && /unavailable|unreachable|error|failed/i.test(body.caveat), JSON.stringify({ mode: body.mode, caveat: body.caveat }));
check("fallback still runs the right tool against real data", body.tools?.[0]?.name === "forecast_meal_demand" && body.tools[0].ok === true && /Recommended production/i.test(body.answer), JSON.stringify(body.tools));
check("fallback responded promptly (no hang)", ms < 15000, `${ms}ms`);
console.log("  caveat:", body.caveat);
const pages = ["/login", "/app/assistant", "/app", "/app/settings"];
let leak = false;
for (const p of pages) {
  const html = await fetch(BASE + p, { headers: { cookie } }).then(r => r.text());
  if (html.includes(KEY)) { leak = true; console.log("  LEAK in", p); }
  if (p === "/app/assistant" && !html.includes("Live AI configured")) console.log("  note: assistant page live copy missing");
}
check("server-side key never reaches HTML pages", !leak);
check("agent response never echoes the key", !JSON.stringify(body).includes(KEY));
const settings = await fetch(BASE + "/app/settings", { headers: { cookie } }).then(r => r.text());
check("settings page reports Live AI configured for the operator", settings.includes("Live AI configured"));
console.log(`\n=== AI-LIVE SUMMARY: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
