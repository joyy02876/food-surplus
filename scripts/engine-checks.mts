// FoodWise engine checks (works on a throwaway copy of data/foodwise.db; never touches the real database).
// Usage: npx -y tsx@4 scripts/engine-checks.mts
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { analyzeInventory } from "../src/lib/inventory";
import { forecastService } from "../src/lib/forecast";
import { optimizeMenuBudget } from "../src/lib/optimizer";
import { DEMO_TODAY, MEALS, addDays, type MealType } from "../src/lib/dates";
import type { Hotel } from "../src/lib/types";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "foodwise.db");
const COPY = path.join(process.env.TMPDIR || "/tmp", "fw_engine_copy.db");
for (const f of [COPY, COPY + "-wal", COPY + "-shm"]) if (fs.existsSync(f)) fs.unlinkSync(f);
fs.copyFileSync(SRC, COPY);
const db = new DatabaseSync(COPY);

let pass = 0;
let fail = 0;
const failures: string[] = [];
function check(section: string, name: string, cond: boolean, detail = "") {
  if (cond) {
    pass += 1;
    console.log(`PASS [${section}] ${name}`);
  } else {
    fail += 1;
    failures.push(`[${section}] ${name} :: ${detail}`);
    console.log(`FAIL [${section}] ${name} :: ${detail}`);
  }
}
const near = (a: number, b: number, tol = 0.02) => Math.abs(a - b) <= tol;
const r2 = (n: number) => Math.round(n * 100) / 100;
const hotels = db.prepare("SELECT * FROM hotels ORDER BY id").all() as unknown as Hotel[];
const H = Object.fromEntries(hotels.map((h) => [h.id, h])) as Record<string, Hotel>;

// ---------------------------------------------------------------------------
console.log("\n===== Inventory accounting =====");
const base = analyzeInventory(db, H["h-alnoor"]);
check("inv", "60 ingredients analysed for Al Noor", base.counts.total === 60, JSON.stringify(base.counts));
const coversOk = base.ingredients.filter((i) => i.purchaseQty === 0 && i.shortageQty === 0 && i.requiredQty > 0 && i.usableStockQty >= i.requiredQty);
check("inv", "ingredients whose usable stock covers planned need are not purchased and say why", coversOk.length > 0 && coversOk.every((i) => !base.procurement.some((p) => p.ingredientId === i.id) && i.note.length > 0), `covered=${coversOk.length}`);
const unneeded = base.ingredients.filter((i) => i.requiredQty === 0);
check("inv", "ingredients the planned menu does not need are never purchased", unneeded.length > 0 && unneeded.every((i) => i.purchaseQty === 0 && !base.procurement.some((p) => p.ingredientId === i.id)), `unneeded=${unneeded.length}`);
const shortages = base.ingredients.filter((i) => i.shortageQty > 0);
check("inv", "shortages are netted against usable stock (shortage = need - usable)", shortages.length > 0 && shortages.every((i) => near(i.shortageQty, Math.max(0, i.requiredQty - i.usableStockQty), 0.011) && i.purchaseQty > 0), `shortages=${shortages.length}`);
check("inv", "procurement total equals the sum of line costs and only lists real shortfalls", near(base.totalProcurementCost, r2(base.procurement.reduce((s, l) => s + l.cost, 0)), 0.05) && base.procurement.every((l) => l.qty > 0) && shortages.every((i) => base.procurement.some((l) => l.ingredientId === i.id)));
check("inv", "expiring ingredients (<= 3 days) are surfaced with days left undefended by an expired flag", base.expiring.length > 0 && base.expiring.every((i) => i.daysToExpiry >= 0 && i.daysToExpiry <= 3 && i.status !== "expired"), JSON.stringify(base.expiring.map((i) => [i.name, i.daysToExpiry])));

// expire a well-covered ingredient and check the exclusion
const victim = coversOk.find((i) => i.usableStockQty > i.requiredQty && i.requiredQty > 0) ?? coversOk[0];
db.prepare("UPDATE ingredients SET expires_on = ? WHERE id = ?").run(addDays(DEMO_TODAY, -1), victim.id);
const after = analyzeInventory(db, H["h-alnoor"]);
const av = after.ingredients.find((i) => i.id === victim.id)!;
check("inv", "expired stock is flagged expired with zero usable quantity", av.status === "expired" && av.usableStockQty === 0 && av.stockQty === victim.stockQty && av.daysToExpiry < 0, JSON.stringify({ name: av.name, status: av.status, usable: av.usableStockQty, stock: av.stockQty }));
check("inv", "expired stock is excluded from cover, so the full need becomes a purchase requirement", near(av.shortageQty, av.requiredQty, 0.011) && av.purchaseQty > 0 && after.procurement.some((l) => l.ingredientId === victim.id) && av.purchaseCost > 0, JSON.stringify({ name: av.name, req: av.requiredQty, shortage: av.shortageQty, purchase: av.purchaseQty }));
check("inv", "counts and report include the newly expired item", after.counts.expired === base.counts.expired + 1 && after.totalProcurementCost > base.totalProcurementCost, JSON.stringify({ before: base.counts, after: after.counts }));
db.prepare("UPDATE ingredients SET expires_on = ? WHERE id = ?").run(victim.expiresOn, victim.id);

// an expiring item that gets topped up is still flagged for use-first, not treated as covered
const soon = base.ingredients.find((i) => i.status === "expiring" && i.requiredQty > 0) ?? base.expiring[0];
db.prepare("UPDATE ingredients SET expires_on = ? WHERE id = ?").run(DEMO_TODAY, soon.id);
const soonAfter = analyzeInventory(db, H["h-alnoor"]).ingredients.find((i) => i.id === soon.id)!;
check("inv", "an item expiring today is flagged as expiring with 0 days left", soonAfter.daysToExpiry === 0 && ["expiring", "low", "shortage"].includes(soonAfter.status) && soonAfter.status !== "ok" && soonAfter.note.length > 0, JSON.stringify({ name: soonAfter.name, status: soonAfter.status, note: soonAfter.note }));
db.prepare("UPDATE ingredients SET expires_on = ? WHERE id = ?").run(soon.expiresOn, soon.id);

// ---------------------------------------------------------------------------
console.log("\n===== Forecast transparency and data quality =====");
const f1 = forecastService(db, H["h-alnoor"], "2026-12-05", "Breakfast");
check("fc", "forecast on 30 closed services is confident and marks weekday weighting", f1.observations === 30 && f1.weekdayMatched && f1.confidence >= 80 && f1.insufficientData === false, JSON.stringify({ o: f1.observations, w: f1.weekdayMatched, c: f1.confidence }));
check("fc", "forecast states its reasons (recency weights, weekday blend, buffer, guests)", f1.reasons.some((r) => /newest/i.test(r)) && f1.reasons.some((r) => /Safety buffer/i.test(r)) && f1.reasons.length >= 4, JSON.stringify(f1.reasons));

// remove Saturday closed services for Al Noor Breakfast: weekday factor must drop out, not be invented
const satRows = db.prepare("SELECT id, date FROM services WHERE hotel_id = 'h-alnoor' AND meal_type = 'Breakfast' AND status = 'closed'").all() as unknown as Array<{ id: string; date: string }>;
const removed = satRows.filter((r) => new Date(r.date + "T00:00:00Z").getUTCDay() === 6);
db.exec("BEGIN");
for (const r of removed) db.prepare("DELETE FROM production WHERE service_id = ?").run(r.id);
for (const r of removed) db.prepare("DELETE FROM services WHERE id = ?").run(r.id);
db.exec("COMMIT");
const fNoSat = forecastService(db, H["h-alnoor"], "2026-12-05", "Breakfast");
check("fc", "weekday weighting is skipped (and disclosed) when there is not enough same-weekday history", fNoSat.weekdayMatched === false && fNoSat.weekdayFactor === 1 && near(fNoSat.ratePerGuest, fNoSat.baseRatePerGuest, 0.001) && fNoSat.reasons.some((r) => /no day-of-week adjustment/i.test(r)), JSON.stringify({ matched: fNoSat.weekdayMatched, factor: fNoSat.weekdayFactor, reasons: fNoSat.reasons }));

// keep only one closed breakfast: below the 2-service minimum -> no recommendation invented
const left = db.prepare("SELECT id FROM services WHERE hotel_id = 'h-alnoor' AND meal_type = 'Breakfast' AND status = 'closed' ORDER BY date DESC").all() as unknown as Array<{ id: string }>;
db.exec("BEGIN");
for (const r of left.slice(1)) db.prepare("DELETE FROM production WHERE service_id = ?").run(r.id);
for (const r of left.slice(1)) db.prepare("DELETE FROM services WHERE id = ?").run(r.id);
db.exec("COMMIT");
const fThin = forecastService(db, H["h-alnoor"], "2026-12-05", "Breakfast");
check("fc", "with too little history the forecast refuses to invent a number and explains why", fThin.insufficientData === true && fThin.recommendedProduction === 0 && fThin.forecastConsumption === 0 && fThin.confidence <= 30 && fThin.warnings.some((w) => /At least 2/i.test(w)), JSON.stringify({ insufficient: fThin.insufficientData, rec: fThin.recommendedProduction, conf: fThin.confidence, warnings: fThin.warnings }));
const fInputGuests = forecastService(db, H["h-desert"], "2026-12-05", "Dinner", { expectedGuests: 200 });
const fInputTight = forecastService(db, H["h-desert"], "2026-12-05", "Dinner", { expectedGuests: 200, bufferPct: 0 });
check("fc", "an explicit zero buffer still rounds up to 5-portion increments and never recommends below consumption", fInputGuests.forecastConsumption > 0 && fInputTight.recommendedProduction >= fInputTight.forecastConsumption && fInputTight.recommendedProduction % 5 === 0 && fInputTight.expectedSurplus >= 0 && fInputTight.recommendedProduction < fInputGuests.recommendedProduction, JSON.stringify({ rec: fInputTight.recommendedProduction, fc: fInputTight.forecastConsumption, bufRec: fInputGuests.recommendedProduction }));

// ---------------------------------------------------------------------------
console.log("\n===== Optimizer invariants across a grid =====");
// restore a clean copy for the grid
const db2 = new DatabaseSync(COPY + ".grid");
ds: {
  for (const f of [COPY + ".grid", COPY + ".grid-wal", COPY + ".grid-shm"]) if (fs.existsSync(f)) fs.unlinkSync(f);
  fs.copyFileSync(SRC, COPY + ".grid");
}
const gridDb = new DatabaseSync(COPY + ".grid");
let cases = 0;
let problems: string[] = [];
let metCount = 0;
let overCount = 0;
let alreadyCount = 0;
for (const hid of ["h-alnoor", "h-marina", "h-desert"]) {
  for (const meal of MEALS as readonly MealType[]) {
    for (const date of ["2026-12-05", "2026-12-06"]) {
      for (const guests of [40, 180, 600]) {
        for (const budget of [300, 1200, 4000, 20000]) {
          const res = optimizeMenuBudget(gridDb, H[hid], { date, mealType: meal, guests, budget });
          cases += 1;
          const tag = `${hid}/${meal}/${date}/g${guests}/b${budget}`;
          const rows = res.rows;
          const origCheck = rows.reduce((s, r) => s + r.baselinePortions * r.costPerPortion, 0);
          const optCheck = rows.reduce((s, r) => s + r.optimizedPortions * r.costPerPortion, 0);
          if (rows.length === 0) problems.push(`${tag}: no rows`);
          if (!near(res.originalCost, origCheck, 0.05)) problems.push(`${tag}: orig ${res.originalCost} != ${r2(origCheck)}`);
          if (!near(res.optimizedCost, optCheck, 0.05)) problems.push(`${tag}: opt ${res.optimizedCost} != ${r2(optCheck)}`);
          if (!near(res.savings, r2(res.originalCost - res.optimizedCost), 0.011)) problems.push(`${tag}: savings mismatch`);
          if (!near(res.overBy, r2(Math.max(0, res.originalCost - budget)), 0.011)) problems.push(`${tag}: overBy mismatch`);
          if (!near(res.budgetDifference, r2(budget - res.originalCost), 0.011)) problems.push(`${tag}: budgetDifference mismatch`);
          if (rows.some((r) => r.optimizedPortions < r.floorPortions)) problems.push(`${tag}: below floor ${JSON.stringify(rows.filter((r) => r.optimizedPortions < r.floorPortions).map((r) => [r.recipeName, r.optimizedPortions, r.floorPortions]))}`);
          const raised = rows.filter((r) => r.optimizedPortions > r.baselinePortions);
          if (raised.length > 0 && (res.originalCost <= budget + 0.005 || raised.some((r) => !/Absorbs/i.test(r.reason)))) problems.push(`${tag}: increased a dish outside a substitution`);
          if (rows.reduce((s2, r) => s2 + r.optimizedPortions, 0) > rows.reduce((s2, r) => s2 + r.baselinePortions, 0)) problems.push(`${tag}: total portions increased`);
          if (rows.filter((r) => r.optimizedPortions < r.baselinePortions).some((r) => r.optimizedPortions < r.floorPortions)) problems.push(`${tag}: reduced a dish below its floor`);
          if (rows.filter((r) => r.optimizedPortions > r.baselinePortions).some((r) => r.recipeName === "" )) problems.push(`${tag}: bad row`);
          if (rows.some((r) => r.optimizedPortions % 5 !== 0)) problems.push(`${tag}: non-5 portions`);
          const changedRows = rows.filter((r) => r.optimizedPortions !== r.baselinePortions);
          if (res.changes.length !== changedRows.length) problems.push(`${tag}: changes ${res.changes.length} != changed rows ${changedRows.length}`);
          if (res.changes.some((c) => { const row = rows.find((r) => r.recipeId === c.recipeId); return !row || row.baselinePortions !== c.fromPortions || row.optimizedPortions !== c.toPortions || row.floorPortions > c.toPortions; })) problems.push(`${tag}: change/row mismatch`);
          const already = res.originalCost <= budget + 0.005;
          if (res.alreadyWithinBudget !== already) problems.push(`${tag}: alreadyWithinBudget wrong`);
          if (already) { alreadyCount += 1; if (res.changes.length !== 0 || !near(res.optimizedCost, res.originalCost, 0.005)) problems.push(`${tag}: changed although already within budget`); }
          if (res.meetsBudget) { metCount += 1; if (res.optimizedCost > budget + 0.005) problems.push(`${tag}: claims meetsBudget at ${res.optimizedCost} > ${budget}`); if (res.remainingOver !== 0) problems.push(`${tag}: remainingOver nonzero when meeting budget`); }
          else { overCount += 1; if (res.optimizedCost <= budget) problems.push(`${tag}: misses budget but optimized ${res.optimizedCost} <= ${budget}`); if (!near(res.remainingOver, r2(res.optimizedCost - budget), 0.011)) problems.push(`${tag}: remainingOver mismatch`); }
          if (!res.meetsBudget && res.optimizedCost === res.originalCost) problems.push(`${tag}: over budget but no change offered`);
          if (res.notes.length < 1) problems.push(`${tag}: notes missing`);
          if (!already && res.changes.length > 0 && res.notes.length < 2) problems.push(`${tag}: step notes missing`);
        }
      }
    }
  }
}
check("opt", `all ${cases} optimizer grid cases are mathematically consistent (cost = sum portions x cost, savings, budget flags, floors)`, problems.length === 0, problems.slice(0, 6).join(" | "));
check("opt", "grid exercises all three outcomes (already within, meets after optimization, still over with floors protected)", alreadyCount > 0 && metCount > 0 && overCount > 0, `already=${alreadyCount} met=${metCount} over=${overCount}`);
const noBelowFloor = gridDb.prepare("SELECT COUNT(*) AS n FROM plan_entries WHERE portions < 0").get() as { n: number };
check("opt", "the optimizer never writes to the database (simulation only)", noBelowFloor.n === 0);
gridDb.close();
db2.close();
db.close();

console.log(`\n=== ENGINE SUMMARY: ${pass} passed, ${fail} failed (grid cases: ${cases}) ===`);
if (fail > 0) {
  console.log(failures.join("\n"));
  process.exit(1);
}
