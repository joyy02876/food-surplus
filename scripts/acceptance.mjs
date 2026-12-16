// FoodWise acceptance suite (HTTP + DB level).
// Usage: reset demo data first, then run:  node scripts/acceptance.mjs main
//        restart the server, then run:       node scripts/acceptance.mjs persist
// Requires the app running (default http://localhost:3100, override with BASE=...).
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const BASE = process.env.BASE || "http://localhost:3100"; // start the app with: PORT=3100 npm run dev
const DB_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "foodwise.db");
const STATE = "/tmp/fw_state.json";
const phase = process.argv[2] || "main";

let pass = 0;
let fail = 0;
const failures = [];
function check(section, name, cond, detail = "") {
  if (cond) {
    pass += 1;
    console.log(`PASS [${section}] ${name}`);
  } else {
    fail += 1;
    failures.push(`[${section}] ${name} :: ${detail}`);
    console.log(`FAIL [${section}] ${name} :: ${detail}`);
  }
}
function section(title) {
  console.log(`\n===== ${title} =====`);
}
const r2 = (n) => Math.round(n * 100) / 100;
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;
const plain = (html) => html.replace(/<!-- -->/g, "");
const ceil5 = (n) => Math.ceil(n / 5) * 5;

async function req(method, path, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

async function login(email, password) {
  const res = await fetch(BASE + "/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const rawCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""];
  const raw = rawCookies.join(" ; ");
  const m = raw.match(/fw_session=([^;]+)/);
  const json = await res.json().catch(() => null);
  return { status: res.status, raw, token: m ? m[1] : null, cookie: m ? `fw_session=${m[1]}` : null, json };
}

const planMap = (entries, date, meal) => {
  const map = {};
  for (const e of entries) if (e.date === date && e.meal_type === meal) map[e.recipe_id] = e.portions;
  return map;
};
const sameMap = (a, b) => JSON.stringify(Object.keys(a).sort().map((k) => [k, a[k]])) === JSON.stringify(Object.keys(b).sort().map((k) => [k, b[k]]));

if (phase === "persist") {
  section("9. Persistence across server restart");
  const state = JSON.parse(fs.readFileSync(STATE, "utf8"));
  const health = await req("GET", "/api/health");
  check("9", "server restarted and healthy", health.status === 200 && health.json?.ok === true, JSON.stringify(health.json).slice(0, 200));
  const plan = await req("GET", "/api/plan", { cookie: state.alCookie });
  check("9", "session cookie survived restart (still authenticated)", plan.status === 200 && Array.isArray(plan.json?.entries), `status=${plan.status}`);
  const afterMap = planMap(plan.json?.entries ?? [], "2026-12-05", "Breakfast");
  check(
    "9",
    "approved optimizer plan changes persisted across restart",
    sameMap(afterMap, state.approvedPlanMap),
    `expected=${JSON.stringify(state.approvedPlanMap)} got=${JSON.stringify(afterMap)}`,
  );
  const props = await req("GET", "/api/proposals", { cookie: state.alCookie });
  const p = (props.json ?? []).find((x) => x.id === state.approvedProposalId);
  check("9", "approved proposal + decision record persisted", p && p.status === "approved" && p.decided_by === "Layla Mansour", JSON.stringify(p ?? {}).slice(0, 200));
  const logs = await req("POST", "/api/agent", { cookie: state.alCookie, body: { question: "Are we exceeding our weekly budget?" } });
  check("9", "agent still answers from persisted data after restart", logs.status === 200 && logs.json?.tools?.[0]?.name === "get_hotel_overview", `status=${logs.status}`);
  const db = new DatabaseSync(DB_PATH);
  const fileOk = fs.existsSync(DB_PATH) && fs.statSync(DB_PATH).size > 0;
  check("9", "SQLite database file exists on disk", fileOk, DB_PATH);
  const dbPlan = {};
  for (const row of db.prepare("SELECT recipe_id, portions FROM plan_entries WHERE hotel_id = 'h-alnoor' AND date = '2026-12-05' AND meal_type = 'Breakfast'").all()) dbPlan[row.recipe_id] = row.portions;
  check("9", "approved portions are physically stored in data/foodwise.db", sameMap(dbPlan, state.approvedPlanMap), JSON.stringify({ db: dbPlan, expected: state.approvedPlanMap }));
  const dbProp = db.prepare("SELECT status, decided_by, decided_at FROM proposals WHERE id = ?").get(state.approvedProposalId);
  check("9", "proposal decision record is physically stored in data/foodwise.db", dbProp?.status === "approved" && dbProp?.decided_by === "Layla Mansour" && typeof dbProp?.decided_at === "string", JSON.stringify(dbProp));
  db.close();
  console.log(`\n=== PERSIST SUMMARY: ${pass} passed, ${fail} failed ===`);
  if (fail > 0) {
    console.log(failures.join("\n"));
    process.exit(1);
  }
  process.exit(0);
}

// ---------------------------------------------------------------------------
// MAIN PHASE
// ---------------------------------------------------------------------------

section("0. Health, auth and route protection");
const health = await req("GET", "/api/health");
check("0", "health endpoint ok", health.status === 200 && health.json?.ok === true && health.json?.app === "FoodWise AI");
check("0", "health reports local-file persistent storage", health.json?.persistent === true && health.json?.storage === "local-file", JSON.stringify(health.json));
check("0", "health reports demo date and fallback AI mode", health.json?.demoToday === "2026-12-04" && health.json?.aiMode === "deterministic-fallback", JSON.stringify(health.json));

const badLogin = await login("manager@alnoor.foodwise.demo", "wrong-password");
check("0", "login with wrong password is rejected (401)", badLogin.status === 401 && badLogin.json?.error === "Invalid email or password.", `status=${badLogin.status} body=${JSON.stringify(badLogin.json)}`);
const alLogin = await login("manager@alnoor.foodwise.demo", "alnoor-demo");
const maLogin = await login("manager@marina.foodwise.demo", "marina-demo");
const deLogin = await login("manager@desert.foodwise.demo", "desert-demo");
check("0", "all three managers can sign in", alLogin.status === 200 && maLogin.status === 200 && deLogin.status === 200);
check("0", "login returns the user's own hotel and role", alLogin.json?.hotel?.id === "h-alnoor" && alLogin.json?.user?.name === "Layla Mansour" && maLogin.json?.hotel?.id === "h-marina" && deLogin.json?.hotel?.id === "h-desert");
check("0", "session cookie is httpOnly", /httponly/i.test(alLogin.raw) && alLogin.token !== null, alLogin.raw);
const AL = alLogin.cookie;
const MA = maLogin.cookie;
const DE = deLogin.cookie;

const unauthProps = await req("GET", "/api/proposals");
const unauthOpt = await req("POST", "/api/optimize", { body: { date: "2026-12-05", mealType: "Breakfast", guests: 100, budget: 500 } });
const unauthExport = await req("GET", "/api/export?type=daily");
const unauthPlan = await req("POST", "/api/plan", { body: {} });
const unauthWaste = await req("POST", "/api/waste", { body: {} });
const unauthAgent = await req("POST", "/api/agent", { body: { question: "hi" } });
check("0", "unauthenticated API requests get 401", [unauthProps, unauthOpt, unauthExport, unauthPlan, unauthWaste, unauthAgent].every((r) => r.status === 401), [unauthProps.status, unauthOpt.status, unauthExport.status, unauthPlan.status, unauthWaste.status, unauthAgent.status].join(","));
const appNoAuth = await req("GET", "/app");
check("0", "unauthenticated /app redirects to /login", [307, 302, 303, 308].includes(appNoAuth.status) && (appNoAuth.headers.get("location") || "").includes("/login"), `status=${appNoAuth.status} loc=${appNoAuth.headers.get("location")}`);
const rootNoAuth = await req("GET", "/");
check("0", "root redirects to /login when signed out", [307, 302, 303, 308].includes(rootNoAuth.status) && (rootNoAuth.headers.get("location") || "").includes("/login"), `status=${rootNoAuth.status} loc=${rootNoAuth.headers.get("location")}`);
const legacy = await req("GET", "/partner");
check("0", "legacy /partner redirects to /login", [307, 302, 303, 308].includes(legacy.status) && (legacy.headers.get("location") || "").includes("/login"), `status=${legacy.status}`);
const loginPage = await req("GET", "/login");
check(
  "0",
  "login page lists all three demo properties and accounts",
  loginPage.status === 200 && ["Al Noor Grand Hotel", "Marina Pearl Resort", "Desert Bloom Retreat", "manager@alnoor.foodwise.demo", "manager@marina.foodwise.demo", "manager@desert.foodwise.demo"].every((s) => loginPage.text.includes(s)),
);

section("1. Hotel isolation and tenant security");
const maProc = await req("POST", "/api/proposals", { cookie: MA, body: { action: "create_procurement" } });
check("1", "Marina can draft her own procurement proposal", maProc.status === 200 && maProc.json?.hotel_id === "h-marina" && maProc.json?.status === "pending", `status=${maProc.status} body=${maProc.text.slice(0, 200)}`);
const marinaProposalId = maProc.json?.id;

const alReadMarina = await req("GET", `/api/proposals?id=${encodeURIComponent(marinaProposalId)}`, { cookie: AL });
check("1", "Al Noor cannot read a Marina proposal by id (404)", alReadMarina.status === 404, `status=${alReadMarina.status}`);
const alList = await req("GET", "/api/proposals", { cookie: AL });
check("1", "Al Noor's proposal list never includes Marina's proposal", alList.status === 200 && Array.isArray(alList.json) && alList.json.every((p) => p.hotel_id === "h-alnoor" && p.id !== marinaProposalId));
const alApproveMarina = await req("POST", "/api/proposals", { cookie: AL, body: { action: "approve", id: marinaProposalId } });
check("1", "Al Noor cannot approve a Marina proposal", alApproveMarina.status === 400, `status=${alApproveMarina.status}`);
const alRejectMarina = await req("POST", "/api/proposals", { cookie: AL, body: { action: "reject", id: marinaProposalId } });
check("1", "Al Noor cannot reject a Marina proposal", alRejectMarina.status === 400, `status=${alRejectMarina.status}`);
const maCheckPending = await req("GET", `/api/proposals?id=${encodeURIComponent(marinaProposalId)}`, { cookie: MA });
check("1", "Marina's proposal is still pending after Al Noor's attempts", maCheckPending.json?.status === "pending");

const crossRecipe = await req("POST", "/api/plan", {
  cookie: AL,
  body: { date: "2026-12-05", mealType: "Breakfast", guests: 100, entries: [{ recipeId: "h-marina:rec:avocado_toast", portions: 50 }] },
});
check("1", "Al Noor cannot write Marina's recipe into a plan (400)", crossRecipe.status === 400 && /does not belong to this hotel/i.test(crossRecipe.json?.error ?? ""), `status=${crossRecipe.status} body=${crossRecipe.text.slice(0, 160)}`);

const fcAl = await req("GET", "/api/forecast?date=2026-12-05&meal=Breakfast", { cookie: AL });
const fcAlForged = await req("GET", "/api/forecast?date=2026-12-05&meal=Breakfast&hotelId=h-marina&hotel_id=h-marina&tenant=h-marina", { cookie: AL });
const fcMa = await req("GET", "/api/forecast?date=2026-12-05&meal=Breakfast", { cookie: MA });
check("1", "client-supplied tenant parameters are ignored (same forecast as without them)", fcAl.status === 200 && JSON.stringify(fcAl.json) === JSON.stringify(fcAlForged.json));
check("1", "Al Noor and Marina forecasts differ (each uses own history)", fcAl.json?.expectedGuests !== fcMa.json?.expectedGuests && fcAl.json?.recommendedProduction !== fcMa.json?.recommendedProduction, `al=${fcAl.json?.expectedGuests}/${fcAl.json?.recommendedProduction} ma=${fcMa.json?.expectedGuests}/${fcMa.json?.recommendedProduction}`);

const alApp = await req("GET", "/app", { cookie: AL });
const alAppForged = await req("GET", "/app?hotel=h-marina&hotelId=h-marina", { cookie: AL });
check("1", "Al Noor dashboard shows Al Noor and no other hotel", alApp.status === 200 && alApp.text.includes("Al Noor Grand Hotel") && !alApp.text.includes("Marina Pearl") && !alApp.text.includes("Desert Bloom"), `status=${alApp.status}`);
check("1", "forged ?hotel= parameter does not switch the dashboard tenant", alAppForged.status === 200 && alAppForged.text.includes("Al Noor Grand Hotel") && !alAppForged.text.includes("Marina Pearl Resort"));
const maApp = await req("GET", "/app", { cookie: MA });
check("1", "Marina dashboard shows Marina and no other hotel", maApp.status === 200 && maApp.text.includes("Marina Pearl Resort") && !maApp.text.includes("Al Noor Grand Hotel") && !maApp.text.includes("Desert Bloom Retreat"));
const deApp = await req("GET", "/app", { cookie: DE });
check("1", "Desert Bloom dashboard shows Desert Bloom and no other hotel", deApp.status === 200 && deApp.text.includes("Desert Bloom Retreat") && !deApp.text.includes("Al Noor Grand Hotel") && !deApp.text.includes("Marina Pearl Resort"));

const db1 = new DatabaseSync(DB_PATH);
const users = db1.prepare("SELECT email, password_hash, password_salt FROM users").all();
check("1", "passwords are stored as salted scrypt hashes, never plaintext", users.length === 3 && users.every((u) => u.password_hash.length === 128 && /^[0-9a-f]+$/.test(u.password_hash) && u.password_salt.length === 32 && !u.password_hash.includes("demo")));
const sessionRows = db1.prepare("SELECT token_hash FROM sessions").all();
check("1", "sessions store a hash of the token, not the raw cookie value", sessionRows.length >= 3 && sessionRows.every((s) => s.token_hash.length === 64 && s.token_hash !== alLogin.token));
const ingCounts = db1.prepare("SELECT hotel_id, COUNT(*) AS n FROM ingredients GROUP BY hotel_id ORDER BY hotel_id").all();
check("1", "each hotel owns 40-60 ingredients (spec range)", ingCounts.length === 3 && ingCounts.every((r) => r.n >= 40 && r.n <= 60), JSON.stringify(ingCounts));
const recCounts = db1.prepare("SELECT hotel_id, COUNT(*) AS n FROM recipes GROUP BY hotel_id").all();
check("1", "each hotel owns 15-20 recipes (spec range)", recCounts.length === 3 && recCounts.every((r) => r.n >= 15 && r.n <= 20), JSON.stringify(recCounts));
const supCounts = db1.prepare("SELECT hotel_id, COUNT(*) AS n FROM suppliers GROUP BY hotel_id").all();
check("1", "each hotel owns 4-6 suppliers (spec range)", supCounts.length === 3 && supCounts.every((r) => r.n >= 4 && r.n <= 6), JSON.stringify(supCounts));
const hist = db1.prepare("SELECT hotel_id, COUNT(DISTINCT date) AS d FROM production GROUP BY hotel_id").all();
check("1", "each hotel has 30 closed history days", hist.length === 3 && hist.every((r) => r.d === 30), JSON.stringify(hist));
const orphanRecipes = db1.prepare("SELECT COUNT(*) AS n FROM recipes r JOIN recipe_items ri ON ri.recipe_id = r.id JOIN ingredients i ON i.id = ri.ingredient_id WHERE i.hotel_id != r.hotel_id").get();
check("1", "no recipe item crosses hotel boundaries", orphanRecipes.n === 0, JSON.stringify(orphanRecipes));

section("2. Demand prediction (transparent forecast)");
const fc = fcAl.json;
check("2", "forecast returns history-based expected guests", fc?.expectedGuests === 271 && fc?.guestsSource === "history" && fc?.observations === 30, JSON.stringify({ g: fc?.expectedGuests, s: fc?.guestsSource, o: fc?.observations }));
check("2", "recommended production = ceil5(forecast consumption x (1 + buffer))", fc?.recommendedProduction === ceil5(fc.forecastConsumption * (1 + fc.bufferPct)), `fc=${fc?.forecastConsumption} buf=${fc?.bufferPct} rec=${fc?.recommendedProduction}`);
check("2", "expected surplus = recommended production - forecast consumption", fc?.expectedSurplus === fc.recommendedProduction - fc.forecastConsumption, JSON.stringify({ s: fc?.expectedSurplus }));
check("2", "weekday weighting applied and disclosed", fc?.weekdayMatched === true && near(fc.ratePerGuest, fc.baseRatePerGuest * fc.weekdayFactor, 0.02), JSON.stringify({ rate: fc?.ratePerGuest, base: fc?.baseRatePerGuest, f: fc?.weekdayFactor }));
check("2", "confidence and historical comparison are reported", fc?.confidence === 95 && fc?.historical?.windowSize === 10 && fc?.historical?.sameWeekday?.date === "2026-11-28");
const perDishOk = fc.recipes.every((r) => r.recommendedProduction === ceil5(r.forecastConsumption * (1 + fc.bufferPct)));
check("2", "every dish recommendation uses the same formula", perDishOk, JSON.stringify(fc.recipes.map((r) => [r.name, r.forecastConsumption, r.recommendedProduction])));
const fcGuests = await req("GET", "/api/forecast?date=2026-12-05&meal=Breakfast&guests=400", { cookie: AL });
check("2", "explicit guest count overrides history guests", fcGuests.json?.expectedGuests === 400 && fcGuests.json?.guestsSource === "input" && fcGuests.json?.forecastConsumption > fc.forecastConsumption, JSON.stringify({ g: fcGuests.json?.expectedGuests, s: fcGuests.json?.guestsSource, c: fcGuests.json?.forecastConsumption }));
check("2", "explicit guest forecast keeps the ceiling formula", fcGuests.json?.recommendedProduction === ceil5(fcGuests.json.forecastConsumption * (1 + fcGuests.json.bufferPct)));
const fcBuf = await req("GET", "/api/forecast?date=2026-12-05&meal=Breakfast&buffer=0.12", { cookie: AL });
check("2", "safety buffer is configurable and disclosed", fcBuf.json?.bufferPct === 0.12 && fcBuf.json?.recommendedProduction === ceil5(fcBuf.json.forecastConsumption * 1.12) && fcBuf.json.recommendedProduction > fc.recommendedProduction, JSON.stringify({ b: fcBuf.json?.bufferPct, rec: fcBuf.json?.recommendedProduction }));
const fcBadMeal = await req("GET", "/api/forecast?date=2026-12-05&meal=Brunch", { cookie: AL });
const fcBadBuf = await req("GET", "/api/forecast?date=2026-12-05&meal=Breakfast&buffer=0.9", { cookie: AL });
const fcBadDate = await req("GET", "/api/forecast?date=04-12-2026&meal=Breakfast", { cookie: AL });
check("2", "invalid forecast inputs are rejected (400)", fcBadMeal.status === 400 && fcBadBuf.status === 400 && fcBadDate.status === 400, [fcBadMeal.status, fcBadBuf.status, fcBadDate.status].join(","));
const fcPage = await req("GET", "/app/forecasting?date=2026-12-05&meal=Breakfast", { cookie: AL });
check("2", "forecasting page renders explanations and figures", fcPage.status === 200 && fcPage.text.includes("How this number was built") && fcPage.text.includes("Recommended production") && fcPage.text.includes("Historical comparison"));

section("3. Waste calculation and recording");
const pancakesCpp = fc.recipes.find((r) => r.recipeId === "h-alnoor:rec:pancakes").costPerPortion;
const wOk = await req("POST", "/api/waste", {
  cookie: AL,
  body: { date: "2026-12-04", mealType: "Breakfast", recipeId: "h-alnoor:rec:pancakes", produced: 120, consumed: 96, discarded: 12, note: "acceptance test entry" },
});
const we = wOk.json?.entry;
check("3", "valid service record is accepted", wOk.status === 200 && we?.produced === 120 && we?.consumed === 96 && we?.discarded === 12, `status=${wOk.status} body=${wOk.text.slice(0, 200)}`);
check("3", "surplus = produced - consumed", we?.surplus === 24, JSON.stringify(we));
check("3", "surplus % and waste % = share of production", near(we?.surplusPct, 20, 0.05) && near(we?.wastePct, 10, 0.05), JSON.stringify({ sp: we?.surplusPct, wp: we?.wastePct }));
check("3", "financial impact = portions x recipe cost per portion", near(we?.surplusCost, r2(24 * pancakesCpp)) && near(we?.discardCost, r2(12 * pancakesCpp)), `cpp=${pancakesCpp} sc=${we?.surplusCost} dc=${we?.discardCost}`);
const dbW = new DatabaseSync(DB_PATH);
const manualRows = dbW.prepare("SELECT * FROM production WHERE hotel_id = ? AND recipe_id = ? AND date = ? AND meal_type = ? AND source = 'manual'").all("h-alnoor", "h-alnoor:rec:pancakes", "2026-12-04", "Breakfast");
check("3", "manual record persisted to the hotel's production history", manualRows.length === 1 && manualRows[0].produced === 120 && manualRows[0].note === "acceptance test entry", JSON.stringify(manualRows));
dbW.close();
const wAgain = await req("POST", "/api/waste", { cookie: AL, body: { date: "2026-12-04", mealType: "Breakfast", recipeId: "h-alnoor:rec:pancakes", produced: 120, consumed: 96, discarded: 12, note: "acceptance test entry" } });
check("3", "re-recording the same dish/date/meal updates instead of duplicating", wAgain.status === 200 && wAgain.json?.entry?.id === we?.id, `id1=${we?.id} id2=${wAgain.json?.entry?.id}`);
const wBad = [
  ["consumed > produced", { produced: 120, consumed: 130, discarded: 0 }],
  ["discarded > surplus", { produced: 100, consumed: 90, discarded: 15 }],
  ["zero produced", { produced: 0, consumed: 0, discarded: 0 }],
  ["negative value", { produced: -5, consumed: 0, discarded: 0 }],
  ["non numeric", { produced: "many", consumed: 0, discarded: 0 }],
];
for (const [label, nums] of wBad) {
  const res = await req("POST", "/api/waste", { cookie: AL, body: { date: "2026-12-04", mealType: "Breakfast", recipeId: "h-alnoor:rec:pancakes", ...nums } });
  check("3", `rejects invalid record: ${label}`, res.status === 400 && typeof res.json?.error === "string", `status=${res.status} body=${res.text.slice(0, 120)}`);
}
const wWrongMeal = await req("POST", "/api/waste", { cookie: AL, body: { date: "2026-12-04", mealType: "Lunch", recipeId: "h-alnoor:rec:pancakes", produced: 50, consumed: 40, discarded: 5 } });
check("3", "rejects a dish that is not on that meal's menu", wWrongMeal.status === 400 && /not on the Lunch menu/i.test(wWrongMeal.json?.error ?? ""), `status=${wWrongMeal.status} body=${wWrongMeal.text.slice(0, 160)}`);
const wUnknownRecipe = await req("POST", "/api/waste", { cookie: AL, body: { date: "2026-12-04", mealType: "Breakfast", recipeId: "h-marina:rec:pancakes", produced: 50, consumed: 40, discarded: 5 } });
check("3", "rejects a recipe from another hotel", wUnknownRecipe.status === 400, `status=${wUnknownRecipe.status}`);
const wBadDate = await req("POST", "/api/waste", { cookie: AL, body: { date: "2026-13-40", mealType: "Breakfast", recipeId: "h-alnoor:rec:pancakes", produced: 50, consumed: 40, discarded: 5 } });
check("3", "rejects an invalid date", wBadDate.status === 400);
const wastePage = await req("GET", "/app/waste?days=7", { cookie: AL });
check(
  "3",
  "waste page distinguishes usable surplus from discarded and shows the new record",
  wastePage.status === 200 && wastePage.text.includes("Usable surplus") && wastePage.text.includes("Discarded portions") && wastePage.text.includes("acceptance test entry") && wastePage.text.includes("Surplus is not the same as waste"),
);

section("4. Inventory and procurement accounting");
const invPage = await req("GET", "/app/inventory", { cookie: AL });
check("4", "inventory page renders procurement plan and alerts", invPage.status === 200 && invPage.text.includes("Procurement plan") && invPage.text.includes("Expiry alerts") && invPage.text.includes("Ingredient register"));
check("4", "expiring ingredients within 3 days are flagged (Strawberries, Milk)", invPage.text.includes("Strawberries") && invPage.text.includes("Milk") && invPage.text.includes("Expiring soon"));
check("4", "all 60 ingredients are listed with reorder points and expiry", plain(invPage.text).includes("All 60 ingredients, stock to shelf") && invPage.text.includes("Reorder point") && invPage.text.includes("Expires") && plain(invPage.text).includes("How stock is counted"));
check("4", "shortages are separated from healthy stock", invPage.text.includes("Shortage") && invPage.text.includes("Total procurement cost") && invPage.text.includes("Fully covered") === false);
const invMa = await req("GET", "/app/inventory", { cookie: MA });
check("4", "Marina inventory page shows Marina data only", invMa.status === 200 && invMa.text.includes("Marina Pearl Resort") && invMa.text.includes("Salmon"));

section("5. Budget-aware menu optimization");
const deOpt = await req("POST", "/api/optimize", { cookie: DE, body: { date: "2026-12-05", mealType: "Breakfast", guests: 80, budget: 900 } });
const dopt = deOpt.json;
check("5", "Desert Bloom optimizer returns a result", deOpt.status === 200 && typeof dopt?.originalCost === "number", `status=${deOpt.status} body=${deOpt.text.slice(0, 200)}`);
const dOrigCheck = dopt.rows.reduce((s, r) => s + r.baselinePortions * r.costPerPortion, 0);
const dOptCheck = dopt.rows.reduce((s, r) => s + r.optimizedPortions * r.costPerPortion, 0);
check("5", "original cost is the mathematically consistent sum of baseline portions x recipe cost", near(dopt.originalCost, dOrigCheck, 0.05), `reported=${dopt.originalCost} computed=${r2(dOrigCheck)}`);
check("5", "optimized cost is the mathematically consistent sum of optimized portions x recipe cost", near(dopt.optimizedCost, dOptCheck, 0.05), `reported=${dopt.optimizedCost} computed=${r2(dOptCheck)}`);
check("5", "savings and overage figures are consistent with original, optimized and budget", near(dopt.savings, r2(dopt.originalCost - dopt.optimizedCost)) && near(dopt.overBy, r2(Math.max(0, dopt.originalCost - dopt.budget))) && near(dopt.budgetDifference, r2(dopt.budget - dopt.originalCost)) && dopt.savings > 0, JSON.stringify({ o: dopt.originalCost, opt: dopt.optimizedCost, s: dopt.savings, over: dopt.overBy, bd: dopt.budgetDifference }));
check("5", "a cheaper alternative meets the realistic budget", dopt.meetsBudget === true && dopt.alreadyWithinBudget === false && dopt.optimizedCost <= 900 && dopt.remainingOver === 0 && dopt.optimizedCost <= 900 && dopt.optimizedCost < dopt.originalCost, JSON.stringify({ meets: dopt.meetsBudget, opt: dopt.optimizedCost, bd: dopt.budgetDifference }));
check("5", "every dish stays at or above its minimum service floor", dopt.rows.every((r) => r.optimizedPortions >= r.floorPortions && r.optimizedPortions >= 0), JSON.stringify(dopt.rows.map((r) => [r.recipeName, r.floorPortions, r.optimizedPortions])));
const dChangesOk = dopt.changes.every((c) => {
  const row = dopt.rows.find((r) => r.recipeId === c.recipeId);
  return row && row.baselinePortions === c.fromPortions && row.optimizedPortions === c.toPortions && c.toPortions >= row.floorPortions && c.fromPortions !== c.toPortions;
});
check("5", "proposed changes match the optimized rows and respect floors", dChangesOk && dopt.changes.length === dopt.rows.filter((r) => r.baselinePortions !== r.optimizedPortions).length, JSON.stringify(dopt.changes.map((c) => [c.recipeName, c.fromPortions, c.toPortions])));
check("5", "optimizer explains its steps and keeps a saved-plan audit trail", Array.isArray(dopt.notes) && dopt.notes.length >= 3 && dopt.baselineSource === "saved_plan");

const alTight = await req("POST", "/api/optimize", { cookie: AL, body: { date: "2026-12-05", mealType: "Breakfast", guests: 180, budget: 1800 } });
const at = alTight.json;
const atOrigCheck = (at?.rows ?? []).reduce((s, r) => s + r.baselinePortions * r.costPerPortion, 0);
const atOptCheck = (at?.rows ?? []).reduce((s, r) => s + r.optimizedPortions * r.costPerPortion, 0);
check("5", "Al Noor 180-guest breakfast at AED 1,800 is brought within budget with consistent math", near(at?.originalCost, 2157.65) && at?.meetsBudget === true && at?.overBy === 357.65 && at?.optimizedCost <= 1800, JSON.stringify({ o: at?.originalCost, opt: at?.optimizedCost, s: at?.savings, meets: at?.meetsBudget }));
check("5", "Al Noor optimized rows reconcile to original and optimized cost and respect floors", near(at?.originalCost, atOrigCheck, 0.05) && near(at?.optimizedCost, atOptCheck, 0.05) && near(at?.savings, r2(at.originalCost - at.optimizedCost)) && at.rows.every((r) => r.optimizedPortions >= r.floorPortions) && at.rows.some((r) => r.optimizedPortions !== r.baselinePortions), JSON.stringify({ reported: [at?.originalCost, at?.optimizedCost], computed: [r2(atOrigCheck), r2(atOptCheck)] }));
const alimpossible = await req("POST", "/api/optimize", { cookie: AL, body: { date: "2026-12-05", mealType: "Breakfast", guests: 180, budget: 250 } });
const ai = alimpossible.json;
check("5", "impossible budget reports remaining overage and does not cut below floors", ai?.meetsBudget === false && ai?.remainingOver > 0 && ai?.rows.every((r) => r.optimizedPortions >= r.floorPortions) && near(ai.remainingOver, r2(ai.optimizedCost - 250)), JSON.stringify({ meets: ai?.meetsBudget, ro: ai?.remainingOver, opt: ai?.optimizedCost }));
const alAlready = await req("POST", "/api/optimize", { cookie: AL, body: { date: "2026-12-05", mealType: "Breakfast", guests: 180, budget: 5000 } });
check("5", "a generous budget returns alreadyWithinBudget with no changes", alAlready.json?.alreadyWithinBudget === true && alAlready.json?.changes?.length === 0 && alAlready.json?.savings === 0, JSON.stringify({ a: alAlready.json?.alreadyWithinBudget, c: alAlready.json?.changes?.length }));
const optNoChangesProp = await req("POST", "/api/proposals", { cookie: AL, body: { action: "create_optimizer", date: "2026-12-05", mealType: "Breakfast", guests: 180, budget: 5000 } });
check("5", "no proposal is created when the menu already fits the budget", optNoChangesProp.status === 400 && /already fits/i.test(optNoChangesProp.json?.error ?? ""), `status=${optNoChangesProp.status} body=${optNoChangesProp.text.slice(0, 120)}`);
const optBad = [
  ["guests 0", { date: "2026-12-05", mealType: "Breakfast", guests: 0, budget: 900 }],
  ["negative budget", { date: "2026-12-05", mealType: "Breakfast", guests: 80, budget: -5 }],
  ["bad meal", { date: "2026-12-05", mealType: "Brunch", guests: 80, budget: 900 }],
  ["bad date", { date: "tomorrow", mealType: "Breakfast", guests: 80, budget: 900 }],
  ["fractional guests", { date: "2026-12-05", mealType: "Breakfast", guests: 80.5, budget: 900 }],
];
for (const [label, body] of optBad) {
  const res = await req("POST", "/api/optimize", { cookie: DE, body });
  check("5", `optimizer rejects invalid input: ${label}`, res.status === 400 && typeof res.json?.error === "string", `status=${res.status} body=${res.text.slice(0, 100)}`);
}
const planPage = await req("GET", "/app/planning?date=2026-12-05&meal=Breakfast", { cookie: AL });
check("5", "planning page renders saved plan, optimizer and proposals sections", planPage.status === 200 && planPage.text.includes("Saved plan") && planPage.text.includes("Budget-aware menu optimization") && planPage.text.includes("Proposals &amp; decision history") && planPage.text.includes("All dishes, floors and forecast") === false);

section("6. AI agent tool routing (deterministic fallback engine)");
const ask = async (question) => (await req("POST", "/api/agent", { cookie: AL, body: { question } })).json;
const toolNames = (res) => (res?.tools ?? []).map((t) => t.name);
const fcBeforeAgent = (await req("GET", "/api/forecast?date=2026-12-05&meal=Breakfast", { cookie: AL })).json;
const aFc = await ask("How much food should we prepare for tomorrow's breakfast?");
check("6", "forecast question calls forecast_meal_demand", toolNames(aFc).includes("forecast_meal_demand") && aFc?.mode === "fallback" && aFc?.needsClarification === false, JSON.stringify(toolNames(aFc)));
check("6", "forecast answer quotes the engine's real figures, not invented ones", aFc?.answer?.includes(String(fcBeforeAgent.recommendedProduction)) && aFc?.answer?.includes(String(fcBeforeAgent.expectedSurplus)) && aFc?.answer?.includes(fcBeforeAgent.recommendedCost.toFixed(2)), `want rec=${fcBeforeAgent.recommendedProduction} surplus=${fcBeforeAgent.expectedSurplus} cost=${fcBeforeAgent.recommendedCost.toFixed(2)} got=${aFc?.answer?.slice(0, 200)}`);
check("6", "fallback answers are labelled with a caveat", typeof aFc?.caveat === "string" && /deterministic/i.test(aFc.caveat));
const aWaste = await ask("Why did we waste so much food yesterday?");
check("6", "waste question calls a surplus/waste tool", ["calculate_food_surplus", "get_historical_performance"].some((n) => toolNames(aWaste).includes(n)) && aWaste?.tools?.every((t) => t.ok), JSON.stringify(toolNames(aWaste)));
const aSurplus = await ask("Which meals consistently generate the highest surplus?");
check("6", "highest-surplus question calls a surplus/history tool and ranks meal services", ["calculate_food_surplus", "get_historical_performance"].some((n) => toolNames(aSurplus).includes(n)) && /Breakfast service/i.test(aSurplus?.answer ?? "") && /%/.test(aSurplus?.answer ?? ""), JSON.stringify(toolNames(aSurplus)));
const aExpire = await ask("What ingredients will expire soon?");
check("6", "expiry question calls analyze_inventory and names real stock", toolNames(aExpire).includes("analyze_inventory") && /Strawberries/i.test(aExpire?.answer ?? "") && /Milk/i.test(aExpire?.answer ?? ""), JSON.stringify(toolNames(aExpire)));
const aBudget = await ask("Are we exceeding our weekly budget?");
check("6", "weekly budget question calls get_hotel_overview with real budget numbers", toolNames(aBudget)[0] === "get_hotel_overview" && aBudget?.answer?.includes("77350.00") && aBudget?.answer?.includes("71821.75"), JSON.stringify(toolNames(aBudget)));
const aBuy = await ask("Which ingredient should we purchase first?");
check("6", "purchase-priority question calls analyze_inventory", toolNames(aBuy).includes("analyze_inventory"), JSON.stringify(toolNames(aBuy)));
const aCompare = await ask("Compare our food efficiency this week with last week.");
check("6", "week-vs-week efficiency question calls get_historical_performance", toolNames(aCompare).includes("get_historical_performance") && /efficien/i.test(aCompare?.answer ?? ""), JSON.stringify(toolNames(aCompare)));
const aMealCost = await ask("How much does it cost to serve breakfast to 180 guests?");
check("6", "meal cost question calls calculate_meal_cost", toolNames(aMealCost).includes("calculate_meal_cost"), JSON.stringify(toolNames(aMealCost)));
const aRecs = await ask("What do you recommend we do first?");
check("6", "recommendation question calls generate_recommendations", toolNames(aRecs).includes("generate_recommendations"), JSON.stringify(toolNames(aRecs)));

const planBeforeAgent = await req("GET", "/api/plan", { cookie: AL });
const optNow = (await req("POST", "/api/optimize", { cookie: AL, body: { date: "2026-12-05", mealType: "Breakfast", guests: 180, budget: 1800 } })).json;
const aOpt = await ask("Can you optimize tomorrow's breakfast for 180 guests with a AED 1800 budget?");
check("6", "optimize question calls optimize_menu_budget and drafts a proposal", toolNames(aOpt).includes("optimize_menu_budget") && typeof aOpt?.proposalId === "string" && aOpt?.needsClarification === false, JSON.stringify({ tools: toolNames(aOpt), pid: aOpt?.proposalId }));
check("6", "optimize answer uses the optimizer's real figures, not invented ones", aOpt?.answer?.includes(optNow.originalCost.toFixed(2)) && aOpt?.answer?.includes(optNow.optimizedCost.toFixed(2)) && aOpt?.answer?.includes(optNow.savings.toFixed(2)), `want ${optNow.originalCost.toFixed(2)}/${optNow.optimizedCost.toFixed(2)}/${optNow.savings.toFixed(2)} got=${aOpt?.answer?.slice(0, 260)}`);
const planAfterAgent = await req("GET", "/api/plan", { cookie: AL });
check("6", "agent proposal creation leaves the saved plan untouched", sameMap(planMap(planBeforeAgent.json?.entries ?? [], "2026-12-05", "Breakfast"), planMap(planAfterAgent.json?.entries ?? [], "2026-12-05", "Breakfast")));
const aOpt2 = await ask("Can you optimize tomorrow's breakfast for 180 guests with a AED 1800 budget?");
check("6", "repeating the optimize question reuses the same pending proposal (no duplicates)", aOpt2?.proposalId === aOpt?.proposalId, `first=${aOpt?.proposalId} second=${aOpt2?.proposalId}`);
const agentPropRow = await req("GET", `/api/proposals?id=${encodeURIComponent(aOpt.proposalId)}`, { cookie: AL });
check("6", "agent-drafted proposal is pending and holds the same optimized cost", agentPropRow.json?.status === "pending" && near(agentPropRow.json?.optimized_cost, optNow.optimizedCost) && agentPropRow.json?.kind === "budget_optimization", JSON.stringify({ s: agentPropRow.json?.status, c: agentPropRow.json?.optimized_cost }));
const aCurrency = await ask("Optimize dinner for 120 guests with a €300 budget");
check("6", "non-AED currency is disclosed as treated as AED (spec example uses €)", toolNames(aCurrency).includes("optimize_menu_budget") && /treated as AED/i.test(aCurrency?.answer ?? ""), JSON.stringify({ t: toolNames(aCurrency), a: aCurrency?.answer?.slice(0, 160) }));

section("7. Ambiguity handling");
const amb1 = await ask("How much food should we prepare?");
check("7", "ambiguous forecast question asks a clarifying question without running tools", amb1?.needsClarification === true && (amb1?.tools ?? []).length === 0 && /which meal|breakfast|lunch|dinner/i.test(amb1?.answer ?? ""), JSON.stringify({ c: amb1?.needsClarification, t: toolNames(amb1) }));
const amb2 = await ask("Optimize the menu for guests");
check("7", "incomplete optimize request asks for meal, guests and budget", amb2?.needsClarification === true && (amb2?.tools ?? []).length === 0 && /meal/i.test(amb2?.answer ?? "") && /guest/i.test(amb2?.answer ?? "") && /budget/i.test(amb2?.answer ?? ""), JSON.stringify({ c: amb2?.needsClarification, a: amb2?.answer?.slice(0, 160) }));
const amb3 = await ask("What is the capital of France?");
check("7", "unrelated question is redirected with clarification, no hallucinated answer", amb3?.needsClarification === true && (amb3?.tools ?? []).length === 0, JSON.stringify({ c: amb3?.needsClarification }));
const agentEmpty = await req("POST", "/api/agent", { cookie: AL, body: { question: "   " } });
const agentLong = await req("POST", "/api/agent", { cookie: AL, body: { question: "a".repeat(1001) } });
check("7", "empty and oversized questions are rejected (400)", agentEmpty.status === 400 && agentLong.status === 400, [agentEmpty.status, agentLong.status].join(","));

section("8. Human approval gating");
const planPre = planMap(planAfterAgent.json?.entries ?? [], "2026-12-05", "Breakfast");
const createOptProp = await req("POST", "/api/proposals", { cookie: AL, body: { action: "create_optimizer", date: "2026-12-05", mealType: "Breakfast", guests: 180, budget: 1800 } });
const optProp = createOptProp.json;
check("8", "optimizer result is drafted as a pending proposal (dedup with agent's pending one)", createOptProp.status === 200 && optProp?.status === "pending" && optProp?.id === aOpt?.proposalId, `status=${createOptProp.status} id=${optProp?.id}`);
const planPostCreate = planMap((await req("GET", "/api/plan", { cookie: AL })).json?.entries ?? [], "2026-12-05", "Breakfast");
check("8", "drafting the proposal does not change the saved plan", sameMap(planPre, planPostCreate), JSON.stringify({ pre: planPre, post: planPostCreate }));
const propDetails = JSON.parse(optProp.payload);
const firstChange = propDetails.changes[0];
const sandboxEdit = propDetails.changes.map((c) => ({ recipeId: c.recipeId, toPortions: c.recipeId === firstChange.recipeId ? 40 : c.toPortions }));
const badEdit = await req("POST", "/api/proposals", { cookie: AL, body: { action: "edit", id: optProp.id, changes: sandboxEdit, note: "try to cut below floor" } });
check("8", "editing a portion below its service floor is rejected", badEdit.status === 400 && /floor/i.test(badEdit.json?.error ?? ""), `status=${badEdit.status} body=${badEdit.text.slice(0, 160)}`);
const pancakesChange = propDetails.changes.find((c) => c.recipeId === "h-alnoor:rec:pancakes");
const validEdit = await req("POST", "/api/proposals", {
  cookie: AL,
  body: {
    action: "edit",
    id: optProp.id,
    note: "Keep pancakes higher for the weekend group",
    changes: propDetails.changes.map((c) => ({ recipeId: c.recipeId, toPortions: c.recipeId === "h-alnoor:rec:pancakes" ? pancakesChange.toPortions + 15 : c.toPortions })),
  },
});
const editedExpected = r2(optNow.optimizedCost + 15 * pancakesCpp);
check("8", "valid edit is accepted, recalculates cost and stays pending", validEdit.status === 200 && validEdit.json?.status === "pending" && near(validEdit.json?.optimized_cost, editedExpected) && near(validEdit.json?.savings, r2(optNow.originalCost - editedExpected)) && validEdit.json?.decided_by == null, `status=${validEdit.status} want=${editedExpected} body=${validEdit.text.slice(0, 220)}`);
const planStill = planMap((await req("GET", "/api/plan", { cookie: AL })).json?.entries ?? [], "2026-12-05", "Breakfast");
check("8", "an edited-but-unapproved proposal still does not change the plan", sameMap(planPre, planStill));
const maApprove = await req("POST", "/api/proposals", { cookie: MA, body: { action: "approve", id: optProp.id } });
check("8", "another hotel's manager cannot approve Al Noor's proposal", maApprove.status === 400, `status=${maApprove.status}`);
const approve = await req("POST", "/api/proposals", { cookie: AL, body: { action: "approve", id: optProp.id, note: "Approved for the weekend" } });
check("8", "manager approval applies the proposal and records who decided", approve.status === 200 && approve.json?.status === "approved" && approve.json?.decided_by === "Layla Mansour" && approve.json?.decision_note === "Approved for the weekend" && typeof approve.json?.decided_at === "string", `status=${approve.status} body=${approve.text.slice(0, 200)}`);
const planAfterApprove = planMap((await req("GET", "/api/plan", { cookie: AL })).json?.entries ?? [], "2026-12-05", "Breakfast");
const editedChanges = JSON.parse(approve.json.payload).changes;
const expectedAfter = { ...planPre };
for (const c of editedChanges) if (c.toPortions > 0) expectedAfter[c.recipeId] = c.toPortions;
const otherKeysSame = Object.keys(planPre).filter((k) => !editedChanges.some((c) => c.recipeId === k)).every((k) => planPre[k] === planAfterApprove[k]);
check("8", "approval applies exactly the proposed portions to the saved plan; untouched dishes stay unchanged", sameMap(expectedAfter, planAfterApprove) && otherKeysSame, JSON.stringify({ expected: expectedAfter, got: planAfterApprove }));
const planEntriesPost = (await req("GET", "/api/plan", { cookie: AL })).json?.entries ?? [];
const guestCols = planEntriesPost.filter((e) => e.date === "2026-12-05" && e.meal_type === "Breakfast").map((e) => e.guests);
check("8", "approval also updates the plan's guest count to the optimized guest count", guestCols.length > 0 && guestCols.every((g) => g === 180), JSON.stringify(guestCols));
const optAfterApprove = (await req("POST", "/api/optimize", { cookie: AL, body: { date: "2026-12-05", mealType: "Breakfast", guests: 180, budget: 1800 } })).json;
check("8", "re-running the optimizer on the approved plan is consistent and never shows a dish below its floor", optAfterApprove?.alreadyWithinBudget === true && near(optAfterApprove?.originalCost, editedExpected) && optAfterApprove?.rows?.every((r) => r.optimizedPortions >= r.floorPortions), JSON.stringify({ already: optAfterApprove?.alreadyWithinBudget, orig: optAfterApprove?.originalCost, want: editedExpected }));
const doubleApprove = await req("POST", "/api/proposals", { cookie: AL, body: { action: "approve", id: optProp.id } });
const editDecided = await req("POST", "/api/proposals", { cookie: AL, body: { action: "edit", id: optProp.id, changes: editedChanges } });
check("8", "an already-decided proposal cannot be approved or edited again", doubleApprove.status === 400 && editDecided.status === 400 && /already approved/i.test(doubleApprove.json?.error ?? ""), `approve=${doubleApprove.status} edit=${editDecided.status}`);

const procProp = await req("POST", "/api/proposals", { cookie: AL, body: { action: "create_procurement" } });
check("8", "procurement list can be drafted as a pending proposal", procProp.status === 200 && procProp.json?.status === "pending" && procProp.json?.kind === "procurement" && Array.isArray(JSON.parse(procProp.json.payload).items), `status=${procProp.status} body=${procProp.text.slice(0, 160)}`);
const procReject = await req("POST", "/api/proposals", { cookie: AL, body: { action: "reject", id: procProp.json.id, note: "Supplier visit is tomorrow - will re-draft" } });
check("8", "rejection is recorded with the note and applies nothing", procReject.status === 200 && procReject.json?.status === "rejected" && procReject.json?.decided_by === "Layla Mansour", `status=${procReject.status} body=${procReject.text.slice(0, 160)}`);
const procApproveAfterReject = await req("POST", "/api/proposals", { cookie: AL, body: { action: "approve", id: procProp.json.id } });
check("8", "a rejected proposal can no longer be approved", procApproveAfterReject.status === 400 && /already rejected/i.test(procApproveAfterReject.json?.error ?? ""));

const adjCreate = await req("POST", "/api/proposals", { cookie: AL, body: { action: "create_adjustment", date: "2026-12-07", mealType: "Breakfast" } });
if (adjCreate.status === 200) {
  const adj = adjCreate.json;
  const plan07Before = planMap((await req("GET", "/api/plan", { cookie: AL })).json?.entries ?? [], "2026-12-07", "Breakfast");
  const adjChanges = JSON.parse(adj.payload).changes;
  const adjPlanUnchanged = sameMap(plan07Before, planMap((await req("GET", "/api/plan", { cookie: AL })).json?.entries ?? [], "2026-12-07", "Breakfast"));
  const adjApprove = await req("POST", "/api/proposals", { cookie: AL, body: { action: "approve", id: adj.id, note: "Approved adjustment" } });
  const plan07After = planMap((await req("GET", "/api/plan", { cookie: AL })).json?.entries ?? [], "2026-12-07", "Breakfast");
  const exp07 = { ...plan07Before };
  for (const c of adjChanges) if (c.toPortions > 0) exp07[c.recipeId] = c.toPortions;
  check("8", "production adjustment is drafted as a proposal, then applies on approval", adj.status === "pending" && adj.kind === "production_adjustment" && adjChanges.length > 0 && adjPlanUnchanged && adjApprove.status === 200 && sameMap(exp07, plan07After), JSON.stringify({ adjStatus: adj.status, changes: adjChanges.length, approve: adjApprove.status, exp: exp07, got: plan07After }));
} else {
  check("8", "production adjustment is drafted as a proposal, then applies on approval", false, `create_adjustment status=${adjCreate.status} body=${adjCreate.text.slice(0, 160)}`);
}

section("10. Error handling and validation");
const PL = async (body) => req("POST", "/api/plan", { cookie: AL, body });
const planBad = [
  ["bad date", { date: "not-a-date", mealType: "Breakfast", entries: [{ recipeId: "h-alnoor:rec:pancakes", portions: 100 }] }],
  ["bad meal", { date: "2026-12-05", mealType: "Brunch", entries: [{ recipeId: "h-alnoor:rec:pancakes", portions: 100 }] }],
  ["unscheduled date", { date: "2026-12-25", mealType: "Breakfast", entries: [{ recipeId: "h-alnoor:rec:pancakes", portions: 100 }] }],
  ["guests 0", { date: "2026-12-05", mealType: "Breakfast", guests: 0, entries: [{ recipeId: "h-alnoor:rec:pancakes", portions: 100 }] }],
  ["empty entries", { date: "2026-12-05", mealType: "Breakfast", entries: [] }],
  ["all zero portions", { date: "2026-12-05", mealType: "Breakfast", entries: [{ recipeId: "h-alnoor:rec:pancakes", portions: 0 }] }],
  ["negative portions", { date: "2026-12-05", mealType: "Breakfast", entries: [{ recipeId: "h-alnoor:rec:pancakes", portions: -5 }] }],
  ["wrong meal dish", { date: "2026-12-05", mealType: "Breakfast", entries: [{ recipeId: "h-alnoor:rec:chicken_wrap", portions: 50 }] }],
  ["duplicate dish", { date: "2026-12-05", mealType: "Breakfast", entries: [{ recipeId: "h-alnoor:rec:pancakes", portions: 50 }, { recipeId: "h-alnoor:rec:pancakes", portions: 60 }] }],
  ["unknown recipe", { date: "2026-12-05", mealType: "Breakfast", entries: [{ recipeId: "h-alnoor:rec:does_not_exist", portions: 50 }] }],
];
for (const [label, body] of planBad) {
  const res = await PL(body);
  check("10", `plan saving rejects: ${label}`, res.status === 400 && typeof res.json?.error === "string", `status=${res.status} body=${res.text.slice(0, 100)}`);
}
const proposalBadCases = [
  ["unknown action", { action: "launch_rockets" }],
  ["approve unknown id", { action: "approve", id: "prop-does-not-exist" }],
  ["edit unknown id", { action: "edit", id: "prop-does-not-exist", changes: [{ recipeId: "h-alnoor:rec:pancakes", toPortions: 100 }] }],
  ["approve without id", { action: "approve" }],
  ["create_optimizer missing fields", { action: "create_optimizer", date: "2026-12-05", mealType: "Breakfast" }],
];
for (const [label, body] of proposalBadCases) {
  const res = await req("POST", "/api/proposals", { cookie: AL, body });
  check("10", `proposals API rejects: ${label}`, res.status === 400 && typeof res.json?.error === "string", `status=${res.status} body=${res.text.slice(0, 120)}`);
}
const exportDaily = await req("GET", "/api/export?type=daily", { cookie: AL });
check("10", "CSV export works for daily performance", exportDaily.status === 200 && /text\/csv/.test(exportDaily.headers.get("content-type") ?? "") && /attachment/.test(exportDaily.headers.get("content-disposition") ?? "") && exportDaily.text.includes("Date,Guests") && exportDaily.text.includes("2026-12-03"), `status=${exportDaily.status} ct=${exportDaily.headers.get("content-type")}`);
const exportTypes = ["waste", "usage", "budget", "proposals", "agent"];
const exportResults = [];
for (const t of exportTypes) {
  const res = await req("GET", `/api/export?type=${t}`, { cookie: AL });
  exportResults.push([t, res.status, /text\/csv/.test(res.headers.get("content-type") ?? ""), /attachment/.test(res.headers.get("content-disposition") ?? ""), res.text.length]);
}
check("10", "CSV exports work for every report type", exportResults.every((r) => r[1] === 200 && r[2] && r[3] && r[4] > 40), JSON.stringify(exportResults));
const exportBad = await req("GET", "/api/export?type=payroll", { cookie: AL });
check("10", "unknown export type is rejected (400)", exportBad.status === 400, `status=${exportBad.status}`);
const setBad = [
  ["daily budget too low", { dailyBudget: 10, weeklyBudget: 77350, bufferPct: 0.06 }],
  ["weekly budget negative", { dailyBudget: 11050, weeklyBudget: -1, bufferPct: 0.06 }],
  ["buffer 90%", { dailyBudget: 11050, weeklyBudget: 77350, bufferPct: 0.9 }],
  ["non-numeric", { dailyBudget: "lots", weeklyBudget: 77350, bufferPct: 0.06 }],
];
for (const [label, body] of setBad) {
  const res = await req("POST", "/api/settings", { cookie: AL, body });
  check("10", `settings API rejects: ${label}`, res.status === 400 && typeof res.json?.error === "string", `status=${res.status} body=${res.text.slice(0, 100)}`);
}
const setOk = await req("POST", "/api/settings", { cookie: AL, body: { dailyBudget: 11500, weeklyBudget: 80000, bufferPct: 0.08 } });
const settingsPage = await req("GET", "/app/settings", { cookie: AL });
const appAfterBudget = await req("GET", "/app", { cookie: AL });
check("10", "valid settings change is saved and reflected across the workspace", setOk.status === 200 && setOk.json?.ok === true && plain(settingsPage.text).includes("8.0%") && plain(settingsPage.text).includes("AED 11,500 / AED 80,000") && appAfterBudget.text.includes("11,500"), `status=${setOk.status} body=${setOk.text.slice(0, 120)}`);
const setRestore = await req("POST", "/api/settings", { cookie: AL, body: { dailyBudget: 11050, weeklyBudget: 77350, bufferPct: 0.06 } });
check("10", "settings restored to seeded values", setRestore.status === 200);

// logout invalidates the session
const throwLogin = await login("manager@alnoor.foodwise.demo", "alnoor-demo");
const logout = await req("POST", "/api/logout", { cookie: throwLogin.cookie, body: {} });
const afterLogout = await req("GET", "/api/proposals", { cookie: throwLogin.cookie });
check("10", "logout destroys the session server-side", logout.status === 200 && afterLogout.status === 401, `logout=${logout.status} after=${afterLogout.status}`);
const badJson = await req("POST", "/api/plan", { cookie: AL, body: "not-json-object" });
check("10", "malformed body does not crash the server", [400, 200].includes(badJson.status) || badJson.status < 500, `status=${badJson.status}`);

section("UI pages render for every sidebar section");
for (const [label, path, needle] of [
  ["Overview", "/app", "Here is today"],
  ["Forecasting", "/app/forecasting", "How this number was built"],
  ["Meal Planning", "/app/planning", "Proposals &amp; decision history"],
  ["Inventory", "/app/inventory", "Ingredient register"],
  ["Waste Intelligence", "/app/waste", "Waste Intelligence"],
  ["AI Assistant", "/app/assistant", "Ask a question above"],
  ["Reports", "/app/reports", "Daily food performance"],
  ["Settings", "/app/settings", "Budgets and safety buffer"],
]) {
  const res = await req("GET", path, { cookie: AL });
  const navOk = ["Overview", "Forecasting", "Meal Planning", "Inventory", "Waste Intelligence", "AI Assistant", "Reports", "Settings"].every((item) => res.text.includes(item));
  check("UI", `${label} page renders with full sidebar and content`, res.status === 200 && res.text.includes(needle) && navOk, `status=${res.status} needle=${res.text.includes(needle)} nav=${navOk}`);
}
const legacyPredict = await req("GET", "/app/predict", { cookie: AL });
check("UI", "legacy /app/predict redirects to /app", [307, 302, 303, 308].includes(legacyPredict.status) && (legacyPredict.headers.get("location") || "").includes("/app"), `status=${legacyPredict.status} loc=${legacyPredict.headers.get("location")}`);

fs.writeFileSync(
  STATE,
  JSON.stringify({
    alCookie: AL,
    approvedProposalId: optProp.id,
    approvedPlanMap: planAfterApprove,
  }),
);

console.log(`\n=== SUMMARY: ${pass} passed, ${fail} failed ===`);
if (failures.length > 0) {
  console.log("\nFAILURES:\n" + failures.join("\n"));
  process.exit(1);
}
