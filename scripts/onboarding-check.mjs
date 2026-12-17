// Self-service registration + guided manager setup suite (HTTP + DB level).
// Requires the app running with a fresh/clean seeded DB (default http://localhost:3100, override with BASE=...).
// Run: node scripts/onboarding-check.mjs
// Leaves the database clean: every row created for the test hotel is deleted at the end.
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE || "http://localhost:3100";
const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "foodwise.db");
const TODAY = "2026-12-04";
const plain = (html) => html.replace(/<!-- -->/g, "");
const stamp = Date.now().toString(36);
const EMAIL = `qa-manager-${stamp}@testhotel.demo`;
const PASSWORD = "onboard-test-123";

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

async function req(method, p, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  const res = await fetch(BASE + p, {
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
  const m = rawCookies.join(" ; ").match(/fw_session=([^;]+)/);
  return { status: res.status, cookie: m ? `fw_session=${m[1]}` : null };
}

function cookieFrom(res) {
  const rawCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""];
  const m = rawCookies.join(" ; ").match(/fw_session=([^;]+)/);
  return m ? `fw_session=${m[1]}` : null;
}

const db = new DatabaseSync(DB_PATH);
let hotelId = null;
let userId = null;

try {
  // ------------------------------------------------------------------
  section("1. Registration page & validation");
  const regPage = await req("GET", "/register");
  check("1", "GET /register renders the manager registration form", regPage.status === 200 && plain(regPage.text).includes("Create your manager account"), `status=${regPage.status}`);
  check("1", "registration page links back to sign-in", plain(regPage.text).includes("/login"));

  const badPw = await req("POST", "/api/register", { body: { hotelName: "QA Grand", city: "Dubai", rooms: 120, name: "QA Manager", email: EMAIL, password: "short" } });
  check("1", "short password rejected (400)", badPw.status === 400 && /8 characters/i.test(badPw.json?.error ?? ""), `status=${badPw.status} ${badPw.text.slice(0, 120)}`);

  const badEmail = await req("POST", "/api/register", { body: { hotelName: "QA Grand", city: "Dubai", rooms: 120, name: "QA Manager", email: "not-an-email", password: PASSWORD } });
  check("1", "invalid email rejected (400)", badEmail.status === 400 && /email/i.test(badEmail.json?.error ?? ""), `status=${badEmail.status}`);

  const badRooms = await req("POST", "/api/register", { body: { hotelName: "QA Grand", city: "Dubai", rooms: 0, name: "QA Manager", email: EMAIL, password: PASSWORD } });
  check("1", "rooms = 0 rejected (400)", badRooms.status === 400 && /rooms/i.test(badRooms.json?.error ?? ""), `status=${badRooms.status}`);

  const badName = await req("POST", "/api/register", { body: { hotelName: "Q", city: "Dubai", rooms: 120, name: "QA Manager", email: EMAIL, password: PASSWORD } });
  check("1", "1-character hotel name rejected (400)", badName.status === 400 && /hotel'?s? name/i.test(badName.json?.error ?? ""), `status=${badName.status} ${badName.text.slice(0, 120)}`);

  const demoDup = await req("POST", "/api/register", { body: { hotelName: "QA Grand", city: "Dubai", rooms: 120, name: "QA Manager", email: "manager@alnoor.foodwise.demo", password: PASSWORD } });
  check("1", "existing demo email rejected (409)", demoDup.status === 409 && /already exists/i.test(demoDup.json?.error ?? ""), `status=${demoDup.status}`);

  // ------------------------------------------------------------------
  section("2. Register a brand-new hotel workspace");
  const reg = await req("POST", "/api/register", { body: { hotelName: "QA Grand", city: "Dubai", rooms: 120, name: "QA Manager", email: EMAIL, password: PASSWORD } });
  const newCookie = cookieFrom(reg);
  hotelId = reg.json?.hotel?.id ?? null;
  check("2", "registration succeeds with redirect to /app/setup", reg.status === 200 && reg.json?.ok === true && reg.json?.redirect === "/app/setup", `status=${reg.status} ${reg.text.slice(0, 160)}`);
  check("2", "registration sets an httpOnly session cookie", Boolean(newCookie) && /httponly/i.test(reg.headers.getSetCookie?.().join(";") ?? ""));
  check("2", "hotel id is a fresh custom workspace", typeof hotelId === "string" && hotelId.startsWith("h-custom-"), `hotelId=${hotelId}`);

  const userRow = db.prepare("SELECT id, hotel_id, role, password_hash, password_salt FROM users WHERE email = ?").get(EMAIL);
  userId = userRow?.id ?? null;
  check("2", "user row scoped to the new hotel", userRow?.hotel_id === hotelId && userRow?.role === "General Manager", JSON.stringify(userRow && { hotel: userRow.hotel_id, role: userRow.role }));
  check("2", "password stored as salted scrypt hash (never plaintext)", Boolean(userRow) && userRow.password_hash !== PASSWORD && /^[0-9a-f]{128}$/.test(userRow.password_hash) && /^[0-9a-f]{32}$/.test(userRow.password_salt));
  const hotelRow = db.prepare("SELECT name, city, rooms, scenario_key, daily_budget, weekly_budget, buffer_pct FROM hotels WHERE id = ?").get(hotelId);
  check("2", "hotel row created with custom scenario and default budgets", hotelRow?.name === "QA Grand" && hotelRow?.city === "Dubai" && hotelRow?.rooms === 120 && hotelRow?.scenario_key === "custom" && hotelRow?.daily_budget === 5000, JSON.stringify(hotelRow));
  check("2", "new hotel has no seeded suppliers/ingredients/recipes/services", ["suppliers", "ingredients", "recipes", "services", "production", "plan_entries"].every((t) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE hotel_id = ?`).get(hotelId).n) === 0));
  check("2", "new hotel is not marked as setup-complete", !db.prepare("SELECT 1 AS x FROM hotel_setup WHERE hotel_id = ?").get(hotelId));

  const dup = await req("POST", "/api/register", { body: { hotelName: "QA Grand 2", city: "Dubai", rooms: 80, name: "QA Manager", email: EMAIL, password: PASSWORD } });
  check("2", "duplicate email rejected after registration (409)", dup.status === 409, `status=${dup.status}`);

  const relog = await login(EMAIL, PASSWORD);
  check("2", "new manager can sign in with the registered credentials", relog.status === 200 && Boolean(relog.cookie), `status=${relog.status}`);

  const regWhileLogged = await req("GET", "/register", { cookie: newCookie });
  check("2", "logged-in manager visiting /register is redirected to /app", regWhileLogged.status >= 300 && regWhileLogged.status < 400 && (regWhileLogged.headers.get("location") ?? "").includes("/app"), `status=${regWhileLogged.status} loc=${regWhileLogged.headers.get("location")}`);

  // ------------------------------------------------------------------
  section("3. Guided setup page & empty-workspace pages");
  const setupPage = await req("GET", "/app/setup", { cookie: newCookie });
  const setupHtml = plain(setupPage.text);
  check("3", "GET /app/setup renders for the new manager", setupPage.status === 200 && setupHtml.includes("Set up your hotel workspace") && setupHtml.includes("QA Grand"), `status=${setupPage.status}`);
  check("3", "setup wizard shows the six steps and starts at the hotel profile", setupHtml.includes("Hotel profile") && setupHtml.includes("Suppliers") && setupHtml.includes("Ingredients") && setupHtml.includes("Recipes &amp; menu") && setupHtml.includes("Service schedule") && setupHtml.includes("Review") && setupHtml.includes("Step 1 of 5"));
  check("3", "new workspace has no demo data on its setup page", !setupHtml.includes("Al Noor") && !setupHtml.includes("Farmhouse"));

  const setupUnauth = await req("POST", "/api/setup", { body: { action: "profile", name: "Hack", city: "X", rooms: 1, dailyBudget: 1000, weeklyBudget: 5000, bufferPct: 0.05 } });
  check("3", "unauthenticated setup call is rejected (401)", setupUnauth.status === 401, `status=${setupUnauth.status}`);

  for (const p of ["/app", "/app/forecasting", "/app/planning", "/app/inventory", "/app/waste", "/app/assistant", "/app/reports", "/app/settings", "/app/setup"]) {
    const res = await req("GET", p, { cookie: newCookie });
    check("3", `empty custom workspace renders ${p} (200)`, res.status === 200, `status=${res.status}`);
  }
  const overviewEmpty = await req("GET", "/app", { cookie: newCookie });
  check("3", "Overview shows the setup reminder banner for an unfinished workspace", plain(overviewEmpty.text).includes("Finish setting up QA Grand"));
  check("3", "Overview for a custom workspace does not claim seeded sample history", !plain(overviewEmpty.text).includes("deterministic sample data"));

  const earlyComplete = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "complete" } });
  check("3", "setup cannot be completed while empty", earlyComplete.status === 400 && /not ready/i.test(earlyComplete.json?.error ?? ""), `status=${earlyComplete.status} ${earlyComplete.text.slice(0, 140)}`);

  // ------------------------------------------------------------------
  section("4. Hotel profile & budgets");
  const badBudget = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "profile", name: "QA Grand", city: "Dubai", rooms: 120, dailyBudget: 50, weeklyBudget: 56000, bufferPct: 0.08 } });
  check("4", "daily budget below AED 100 rejected", badBudget.status === 400 && /daily budget/i.test(badBudget.json?.error ?? ""), `status=${badBudget.status}`);

  const badBuffer = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "profile", name: "QA Grand", city: "Dubai", rooms: 120, dailyBudget: 8000, weeklyBudget: 56000, bufferPct: 0.9 } });
  check("4", "safety buffer above 50% rejected", badBuffer.status === 400 && /buffer/i.test(badBuffer.json?.error ?? ""), `status=${badBuffer.status}`);

  const profile = await req("POST", "/api/setup", {
    cookie: newCookie,
    body: { action: "profile", name: "QA Grand Hotel", city: "Dubai Marina", rooms: 150, label: "Test flight", note: "QA workspace", dailyBudget: 8000, weeklyBudget: 56000, bufferPct: 0.08 },
  });
  const hotelAfterProfile = db.prepare("SELECT name, city, rooms, scenario_title, scenario_note, daily_budget, weekly_budget, buffer_pct FROM hotels WHERE id = ?").get(hotelId);
  check("4", "profile saved to the hotel row", profile.status === 200 && profile.json?.ok === true && hotelAfterProfile.name === "QA Grand Hotel" && hotelAfterProfile.city === "Dubai Marina" && hotelAfterProfile.rooms === 150 && hotelAfterProfile.daily_budget === 8000 && hotelAfterProfile.weekly_budget === 56000 && hotelAfterProfile.buffer_pct === 0.08 && hotelAfterProfile.scenario_title === "Test flight", JSON.stringify(hotelAfterProfile));

  // ------------------------------------------------------------------
  section("5. Suppliers");
  const badLead = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_supplier", name: "Desert Farms", leadDays: 99 } });
  check("5", "lead time outside 0–14 days rejected", badLead.status === 400 && /lead time/i.test(badLead.json?.error ?? ""), `status=${badLead.status}`);

  const sup1 = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_supplier", name: "Desert Farms", city: "Al Ain", leadDays: 1 } });
  const sup1Id = sup1.json?.supplier?.id ?? null;
  check("5", "supplier added with default city fallback working", sup1.status === 200 && sup1.json?.ok === true && typeof sup1Id === "string" && sup1Id.startsWith(`${hotelId}:sup:`) && sup1.json?.supplier?.city === "Al Ain" && sup1.json?.supplier?.lead_days === 1, sup1.text.slice(0, 200));

  const supDup = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_supplier", name: "desert farms" } });
  check("5", "duplicate supplier name rejected (case-insensitive)", supDup.status === 400 && /already exists/i.test(supDup.json?.error ?? ""), `status=${supDup.status}`);

  const sup2 = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_supplier", name: "Metro Wholesale" } });
  const sup2Id = sup2.json?.supplier?.id ?? null;
  check("5", "second supplier added with default city = hotel city", sup2.status === 200 && sup2.json?.supplier?.city === "Dubai Marina" && sup2.json?.supplier?.lead_days === 2, sup2.text.slice(0, 200));

  const supTemp = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_supplier", name: "Temp Supplier" } });
  const delSup = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "delete_supplier", id: supTemp.json?.supplier?.id } });
  check("5", "unused supplier can be deleted", delSup.status === 200 && delSup.json?.ok === true && Number(db.prepare("SELECT COUNT(*) AS n FROM suppliers WHERE hotel_id = ?").get(hotelId).n) === 2, delSup.text.slice(0, 160));

  // ------------------------------------------------------------------
  section("6. Ingredients");
  const ingNoSup = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_ingredient", name: "Tomatoes", category: "Produce", unit: "kg", unitPrice: 6.5, expiresOn: "2026-12-10" } });
  check("6", "ingredient without supplier rejected", ingNoSup.status === 400 && /supplier/i.test(ingNoSup.json?.error ?? ""), `status=${ingNoSup.status}`);

  const ingBadCat = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_ingredient", name: "Tomatoes", category: "Snacks", unit: "kg", unitPrice: 6.5, supplierId: sup1Id, expiresOn: "2026-12-10" } });
  check("6", "unknown category rejected", ingBadCat.status === 400 && /category/i.test(ingBadCat.json?.error ?? ""), `status=${ingBadCat.status}`);

  const ingBadPrice = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_ingredient", name: "Tomatoes", category: "Produce", unit: "kg", unitPrice: 0, supplierId: sup1Id, expiresOn: "2026-12-10" } });
  check("6", "zero unit price rejected", ingBadPrice.status === 400 && /unit price/i.test(ingBadPrice.json?.error ?? ""), `status=${ingBadPrice.status}`);

  const ingBadExpiry = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_ingredient", name: "Tomatoes", category: "Produce", unit: "kg", unitPrice: 6.5, supplierId: sup1Id, expiresOn: "10/12/2026" } });
  check("6", "non-ISO expiry rejected", ingBadExpiry.status === 400 && /expiry/i.test(ingBadExpiry.json?.error ?? ""), `status=${ingBadExpiry.status}`);

  const ingForeignSup = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_ingredient", name: "Tomatoes", category: "Produce", unit: "kg", unitPrice: 6.5, supplierId: "h-alnoor:sup-1", expiresOn: "2026-12-10" } });
  check("6", "ingredient with another hotel's supplier rejected", ingForeignSup.status === 400, `status=${ingForeignSup.status}`);

  const ingTom = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_ingredient", name: "Tomatoes", category: "Produce", unit: "kg", unitPrice: 6.5, stockQty: 20, minStock: 5, supplierId: sup1Id, expiresOn: "2026-12-09" } });
  const tomId = ingTom.json?.id ?? null;
  check("6", "ingredient added with generated id", ingTom.status === 200 && ingTom.json?.ok === true && typeof tomId === "string" && tomId.startsWith(`${hotelId}:ing:`), ingTom.text.slice(0, 160));

  const ingEgg = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_ingredient", name: "Eggs", category: "Proteins", unit: "pcs", unitPrice: 1.2, stockQty: 200, minStock: 50, supplierId: sup2Id, expiresOn: "2026-12-06" } });
  const eggId = ingEgg.json?.id ?? null;
  check("6", "second ingredient added", ingEgg.status === 200 && typeof eggId === "string", ingEgg.text.slice(0, 160));

  const ingDup = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_ingredient", name: "tomatoes", category: "Produce", unit: "kg", unitPrice: 7, supplierId: sup1Id, expiresOn: "2026-12-10" } });
  check("6", "duplicate ingredient name rejected", ingDup.status === 400 && /already exists/i.test(ingDup.json?.error ?? ""), `status=${ingDup.status}`);

  const delSupUsed = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "delete_supplier", id: sup1Id } });
  check("6", "supplier with ingredients cannot be deleted", delSupUsed.status === 400 && /supplier for 1 ingredient/i.test(delSupUsed.json?.error ?? ""), `status=${delSupUsed.status} ${delSupUsed.text.slice(0, 140)}`);

  // ------------------------------------------------------------------
  section("7. Recipes & menu");
  const recBadQty = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_recipe", name: "Shakshuka", mealType: "Breakfast", course: "Main", items: [{ ingredientId: tomId, qty: 0 }] } });
  check("7", "recipe line with qty 0 rejected", recBadQty.status === 400 && /quantities/i.test(recBadQty.json?.error ?? ""), `status=${recBadQty.status}`);

  const recForeign = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_recipe", name: "Shakshuka", mealType: "Breakfast", course: "Main", items: [{ ingredientId: "h-alnoor:ing:eggs", qty: 2 }] } });
  check("7", "recipe using another hotel's ingredient rejected", recForeign.status === 400 && /workspace/i.test(recForeign.json?.error ?? ""), `status=${recForeign.status}`);

  const recDupLine = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_recipe", name: "Shakshuka", mealType: "Breakfast", course: "Main", items: [{ ingredientId: tomId, qty: 0.2 }, { ingredientId: tomId, qty: 0.1 }] } });
  check("7", "duplicate ingredient line rejected", recDupLine.status === 400 && /only once/i.test(recDupLine.json?.error ?? ""), `status=${recDupLine.status}`);

  const recBadMeal = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_recipe", name: "Shakshuka", mealType: "Brunch", course: "Main", items: [{ ingredientId: tomId, qty: 0.2 }] } });
  check("7", "unknown meal rejected", recBadMeal.status === 400 && /Breakfast, Lunch or Dinner/i.test(recBadMeal.json?.error ?? ""), `status=${recBadMeal.status}`);

  const rec1 = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_recipe", name: "Shakshuka", mealType: "Breakfast", course: "Main", note: "Baked eggs in tomato sauce", items: [{ ingredientId: tomId, qty: 0.25 }, { ingredientId: eggId, qty: 2 }] } });
  const rec1Id = rec1.json?.id ?? null;
  check("7", "recipe added (Breakfast · Main, two lines)", rec1.status === 200 && rec1.json?.ok === true && typeof rec1Id === "string" && rec1Id.startsWith(`${hotelId}:rec:`), rec1.text.slice(0, 160));
  const rec1Row = db.prepare("SELECT meal_type, course FROM recipes WHERE id = ?").get(rec1Id);
  const rec1Items = db.prepare("SELECT COUNT(*) AS n FROM recipe_items WHERE recipe_id = ?").get(rec1Id).n;
  check("7", "recipe and its two ingredient lines persisted", rec1Row?.meal_type === "Breakfast" && rec1Row?.course === "Main" && Number(rec1Items) === 2, JSON.stringify(rec1Row));

  const rec2 = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_recipe", name: "Tomato salad", mealType: "Lunch", course: "Starter", items: [{ ingredientId: tomId, qty: 0.2 }] } });
  const rec2Id = rec2.json?.id ?? null;
  check("7", "second recipe added (Lunch · Starter)", rec2.status === 200 && typeof rec2Id === "string", rec2.text.slice(0, 160));

  const recDup = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "add_recipe", name: "shakshuka", mealType: "Dinner", course: "Main", items: [{ ingredientId: eggId, qty: 1 }] } });
  check("7", "duplicate recipe name rejected", recDup.status === 400 && /already exists/i.test(recDup.json?.error ?? ""), `status=${recDup.status}`);

  const delIngUsed = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "delete_ingredient", id: tomId } });
  check("7", "ingredient used in recipes cannot be deleted", delIngUsed.status === 400 && /used in 2 recipes/i.test(delIngUsed.json?.error ?? ""), `status=${delIngUsed.status} ${delIngUsed.text.slice(0, 140)}`);

  const setupWithData = await req("GET", "/app/setup", { cookie: newCookie });
  const setupWithDataHtml = plain(setupWithData.text);
  check("7", "setup page lists the custom recipes with computed cost per portion", setupWithData.status === 200 && setupWithDataHtml.includes("Shakshuka") && setupWithDataHtml.includes("Tomato salad") && setupWithDataHtml.includes("4.03"), "expected AED 4.03 = 0.25×6.5 + 2×1.2");
  check("7", "setup page lists the custom ingredients with supplier names", setupWithDataHtml.includes("Tomatoes") && setupWithDataHtml.includes("Eggs") && setupWithDataHtml.includes("Desert Farms") && setupWithDataHtml.includes("Metro Wholesale"));

  // ------------------------------------------------------------------
  section("8. Service schedule");
  const schedBadDate = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "schedule", entries: [{ date: "2026-12-20", mealType: "Breakfast", expectedGuests: 100 }] } });
  check("8", "date outside the next four days rejected", schedBadDate.status === 400 && /Dates must fall between/i.test(schedBadDate.json?.error ?? ""), `status=${schedBadDate.status}`);

  const schedBadGuests = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "schedule", entries: [{ date: TODAY, mealType: "Breakfast", expectedGuests: 1.5 }] } });
  check("8", "fractional guest count rejected", schedBadGuests.status === 400 && /whole number/i.test(schedBadGuests.json?.error ?? ""), `status=${schedBadGuests.status}`);

  const dates = ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"];
  const entries = [];
  for (const date of dates) for (const mealType of ["Breakfast", "Lunch", "Dinner"]) entries.push({ date, mealType, expectedGuests: 60 });
  entries[entries.length - 1].expectedGuests = 0; // 2026-12-07 Dinner: no service
  const sched = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "schedule", entries } });
  const svcRows = db.prepare("SELECT date, meal_type, expected_guests, status FROM services WHERE hotel_id = ? ORDER BY date, meal_type").all(hotelId);
  check("8", "schedule saved (11 services scheduled, 0-guest cell skipped)", sched.status === 200 && sched.json?.ok === true && svcRows.length === 11 && svcRows.every((r) => r.expected_guests === 60 && r.status === "scheduled"), `status=${sched.status} rows=${svcRows.length} ${sched.text.slice(0, 120)}`);
  check("8", "service ids follow the hotel-scoped pattern", svcRows.some((r) => db.prepare("SELECT id FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?").get(hotelId, "2026-12-04", "Breakfast")?.id === `${hotelId}:svc:2026-12-04:Breakfast`));

  const schedUpdate = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "schedule", entries: [{ date: "2026-12-04", mealType: "Breakfast", expectedGuests: 80 }] } });
  const bfGuests = db.prepare("SELECT expected_guests FROM services WHERE hotel_id = ? AND date = ? AND meal_type = ?").get(hotelId, "2026-12-04", "Breakfast")?.expected_guests;
  check("8", "re-saving a cell updates the existing service in place", schedUpdate.status === 200 && bfGuests === 80 && Number(db.prepare("SELECT COUNT(*) AS n FROM services WHERE hotel_id = ?").get(hotelId).n) === 11, `guests=${bfGuests}`);

  // ------------------------------------------------------------------
  section("9. Tenant isolation");
  const newPlan = await req("GET", "/api/plan", { cookie: newCookie });
  check("9", "new workspace plan starts empty (no demo hotel data leaks in)", newPlan.status === 200 && Array.isArray(newPlan.json?.entries) && newPlan.json.entries.length === 0, `status=${newPlan.status} entries=${newPlan.json?.entries?.length}`);
  const newPlanForged = await req("GET", "/api/plan?hotelId=h-alnoor", { cookie: newCookie });
  check("9", "hotelId URL parameter cannot switch tenant", newPlanForged.status === 200 && (newPlanForged.json?.entries?.length ?? 0) === 0);

  const newForecastBefore = await req("GET", "/api/forecast?date=2026-12-05&meal=Breakfast", { cookie: newCookie });
  check("9", "forecast for a brand-new workspace answers without error and flags insufficient data", newForecastBefore.status === 200 && newForecastBefore.json?.insufficientData === true && (newForecastBefore.json?.confidence ?? 100) <= 30, `status=${newForecastBefore.status} conf=${newForecastBefore.json?.confidence}`);

  const newProposals = await req("GET", "/api/proposals", { cookie: newCookie });
  check("9", "new workspace has no proposals inherited from demo hotels", newProposals.status === 200 && (newProposals.json?.proposals?.length ?? 0) === 0, `status=${newProposals.status}`);

  const alCookie = (await login("manager@alnoor.foodwise.demo", "alnoor-demo")).cookie;
  const alSetup = await req("GET", "/app/setup", { cookie: alCookie });
  const alSetupHtml = plain(alSetup.text);
  check("9", "demo hotel (Al Noor) setup page never shows the custom workspace data", alSetup.status === 200 && alSetupHtml.includes("Setup complete.") && !alSetupHtml.includes("QA Grand") && !alSetupHtml.includes("Shakshuka"), `status=${alSetup.status}`);
  const alPlan = await req("GET", "/api/plan", { cookie: alCookie });
  check("9", "demo hotel still has its own untouched plan data", alPlan.status === 200 && (alPlan.json?.entries?.length ?? 0) > 0, `entries=${alPlan.json?.entries?.length}`);

  const newSettings = await req("GET", "/app/settings", { cookie: newCookie });
  const newSettingsHtml = plain(newSettings.text);
  check("9", "custom workspace settings hide the demo accounts card and show its own privacy note", newSettings.status === 200 && newSettingsHtml.includes("Private to QA Grand Hotel") && !newSettingsHtml.includes("manager@alnoor.foodwise.demo"), `status=${newSettings.status}`);
  const alSettings = await req("GET", "/app/settings", { cookie: alCookie });
  const alSettingsHtml = plain(alSettings.text);
  check("9", "demo hotel settings still show its demo account and the hotel setup link", alSettings.status === 200 && alSettingsHtml.includes("manager@alnoor.foodwise.demo") && alSettingsHtml.includes("/app/setup"));

  // ------------------------------------------------------------------
  section("10. Pages & tools with custom data");
  for (const p of ["/app", "/app/forecasting", "/app/planning", "/app/inventory", "/app/waste", "/app/assistant", "/app/reports", "/app/settings", "/app/setup"]) {
    const res = await req("GET", p, { cookie: newCookie });
    check("10", `custom workspace renders ${p} with data (200)`, res.status === 200, `status=${res.status}`);
  }
  const overviewData = plain((await req("GET", "/app", { cookie: newCookie })).text);
  check("10", "Overview reflects the custom hotel and still shows the setup reminder before completion", overviewData.includes("QA Grand Hotel") && overviewData.includes("Finish setting up QA Grand Hotel"));

  const optimize = await req("POST", "/api/optimize", { cookie: newCookie, body: { date: "2026-12-05", mealType: "Breakfast", guests: 60, budget: 500 } });
  check("10", "optimizer runs on the custom menu without a server error", optimize.status === 200 && Array.isArray(optimize.json?.baseline?.entries ?? optimize.json?.entries ?? []), `status=${optimize.status} ${optimize.text.slice(0, 160)}`);

  const planSave = await req("POST", "/api/plan", { cookie: newCookie, body: { date: "2026-12-05", mealType: "Breakfast", guests: 60, entries: [{ recipeId: rec1Id, portions: 60 }] } });
  check("10", "meal plan can be saved for the custom breakfast service", planSave.status === 200 && planSave.json?.ok === true, `status=${planSave.status} ${planSave.text.slice(0, 160)}`);

  const agent = await req("POST", "/api/agent", { cookie: newCookie, body: { question: "How is my kitchen doing this week?" } });
  check("10", "assistant answers for the custom workspace (no crash, no demo data)", agent.status === 200 && typeof (agent.json?.answer ?? agent.json?.text ?? "") === "string" && !JSON.stringify(agent.json ?? {}).includes("Al Noor"), `status=${agent.status} ${agent.text.slice(0, 160)}`);

  // ------------------------------------------------------------------
  section("11. Complete setup & open the workspace");
  const done = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "complete" } });
  check("11", "setup completes once suppliers, ingredients, recipes and services exist", done.status === 200 && done.json?.ok === true && done.json?.redirect === "/app", `status=${done.status} ${done.text.slice(0, 160)}`);
  check("11", "hotel_setup row records the completion timestamp", Boolean(db.prepare("SELECT completed_at FROM hotel_setup WHERE hotel_id = ?").get(hotelId)?.completed_at));

  const setupDone = await req("GET", "/app/setup", { cookie: newCookie });
  check("11", "setup page shows the completed state", setupDone.status === 200 && plain(setupDone.text).includes("Setup complete.") && plain(setupDone.text).includes("Open dashboard"));

  const overviewDone = await req("GET", "/app", { cookie: newCookie });
  check("11", "Overview setup reminder disappears after completion", overviewDone.status === 200 && !plain(overviewDone.text).includes("Finish setting up"));

  const settingsDone = plain((await req("GET", "/app/settings", { cookie: newCookie })).text);
  check("11", "Settings shows the setup summary (2 suppliers, 2 ingredients, 2 recipes, 11 services)", settingsDone.includes("Setup complete") && settingsDone.includes("2 suppliers") && settingsDone.includes("2 ingredients") && settingsDone.includes("2 recipes") && settingsDone.includes("11 scheduled services"));

  // ------------------------------------------------------------------
  section("12. Edit & delete flows after setup");
  const delRecOk = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "delete_recipe", id: rec2Id } });
  check("12", "unused recipe can be deleted after setup complete", delRecOk.status === 200 && !db.prepare("SELECT 1 AS x FROM recipes WHERE id = ?").get(rec2Id), `status=${delRecOk.status}`);
  const delIngOk = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "delete_ingredient", id: eggId } });
  check("12", "ingredient still used by a recipe is protected", delIngOk.status === 400 && /used in 1 recipe/i.test(delIngOk.json?.error ?? ""), `status=${delIngOk.status}`);
  const delSup2Ok = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "delete_supplier", id: sup2Id } });
  check("12", "supplier for an ingredient still in use stays blocked", delSup2Ok.status === 400, `status=${delSup2Ok.status}`);
  const unknown = await req("POST", "/api/setup", { cookie: newCookie, body: { action: "do_something" } });
  check("12", "unknown setup action rejected", unknown.status === 400 && /Unknown setup action/i.test(unknown.json?.error ?? ""), `status=${unknown.status}`);
  const logout = await req("POST", "/api/logout", { cookie: newCookie });
  check("12", "manager can sign out of the new workspace", logout.status === 200);
  const afterLogout = await req("GET", "/api/plan", { cookie: newCookie });
  check("12", "revoked session can no longer read the workspace", afterLogout.status === 401, `status=${afterLogout.status}`);
} finally {
  // Clean up every row created for the test workspace so the DB returns to its clean seeded state.
  if (hotelId) {
    const cleanup = [
      "DELETE FROM production WHERE hotel_id = ?",
      "DELETE FROM plan_entries WHERE hotel_id = ?",
      "DELETE FROM proposals WHERE hotel_id = ?",
      "DELETE FROM agent_logs WHERE hotel_id = ?",
      "DELETE FROM activity WHERE hotel_id = ?",
      "DELETE FROM services WHERE hotel_id = ?",
      "DELETE FROM recipe_items WHERE recipe_id IN (SELECT id FROM recipes WHERE hotel_id = ?)",
      "DELETE FROM recipes WHERE hotel_id = ?",
      "DELETE FROM ingredients WHERE hotel_id = ?",
      "DELETE FROM suppliers WHERE hotel_id = ?",
      "DELETE FROM hotel_setup WHERE hotel_id = ?",
      "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE hotel_id = ?)",
      "DELETE FROM users WHERE hotel_id = ?",
      "DELETE FROM hotels WHERE id = ?",
    ];
    for (const sql of cleanup) db.prepare(sql).run(hotelId);
    console.log(`\nCleaned up test workspace ${hotelId}.`);
  }
  db.close();
}

console.log(`\nOnboarding suite: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log(failures.join("\n"));
  process.exit(1);
}
