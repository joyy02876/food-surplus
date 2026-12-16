import type { DatabaseSync } from "node:sqlite";
import { DEMO_TODAY, MEALS, addDays, fmtDate, type MealType } from "./dates";
import { loadIngredients, loadRecipes, roundMoney } from "./costing";
import type { Hotel, Ingredient } from "./types";

export type StockStatus = "ok" | "low" | "expiring" | "shortage" | "expired";

export interface IngredientAnalysis {
  id: string;
  name: string;
  category: string;
  unit: string;
  stockQty: number;
  usableStockQty: number;
  unitPrice: number;
  minStock: number;
  supplierId: string;
  supplierName: string;
  leadDays: number;
  expiresOn: string;
  daysToExpiry: number;
  requiredQty: number;
  shortageQty: number;
  purchaseQty: number;
  purchaseCost: number;
  stockValue: number;
  status: StockStatus;
  note: string;
}

export interface ProcurementLine {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  cost: number;
  supplier: string;
  leadDays: number;
  neededBy: string;
  reason: string;
}

export interface InventoryAnalysis {
  scope: { from: string; to: string; days: string[]; includesToday: boolean };
  ingredients: IngredientAnalysis[];
  procurement: ProcurementLine[];
  bySupplier: Array<{ supplierId: string; supplier: string; leadDays: number; items: ProcurementLine[]; subtotal: number }>;
  totalProcurementCost: number;
  expiring: IngredientAnalysis[];
  lowStock: IngredientAnalysis[];
  expiringValueAtRisk: number;
  counts: { total: number; ok: number; low: number; expiring: number; shortage: number; expired: number };
  notes: string[];
}

function roundPurchase(qty: number, unit: string): number {
  if (qty <= 0) return 0;
  if (unit === "pcs" || unit === "loaf" || unit === "bunch") return Math.ceil(qty);
  if (unit === "g") return Math.ceil(qty / 10) * 10;
  return Math.ceil(qty * 2) / 2;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
}

export function analyzeInventory(
  db: DatabaseSync,
  hotel: Hotel,
  opts: { date?: string; includeForecastFallback?: boolean } = {},
): InventoryAnalysis {
  const ingredients = loadIngredients(db, hotel.id);
  const recipes = loadRecipes(db, hotel.id);
  const suppliers = db.prepare("SELECT id, name, lead_days FROM suppliers WHERE hotel_id = ?").all(hotel.id) as unknown as Array<{
    id: string;
    name: string;
    lead_days: number;
  }>;
  const supplierMap = new Map(suppliers.map((s) => [s.id, s]));

  const dayList = opts.date ? [opts.date] : [0, 1, 2, 3].map((offset) => addDays(DEMO_TODAY, offset));
  const from = dayList[0];
  const to = dayList[dayList.length - 1];

  const required = new Map<string, { qty: number; neededBy: string }>();
  const planRows = db
    .prepare(
      `SELECT pe.date, pe.meal_type, pe.recipe_id, pe.portions
       FROM plan_entries pe
       WHERE pe.hotel_id = ? AND pe.date >= ? AND pe.date <= ?
       ORDER BY pe.date ASC`,
    )
    .all(hotel.id, from, to) as unknown as Array<{ date: string; meal_type: MealType; recipe_id: string; portions: number }>;

  for (const row of planRows) {
    const recipe = recipes.get(row.recipe_id);
    if (!recipe) continue;
    for (const item of recipe.items) {
      const existing = required.get(item.ingredientId);
      const qty = item.qty * row.portions;
      if (existing) {
        existing.qty += qty;
      } else {
        required.set(item.ingredientId, { qty, neededBy: row.date });
      }
    }
  }

  const analysis: IngredientAnalysis[] = [];
  for (const ing of ingredients.values()) {
    const req = required.get(ing.id);
    const requiredQty = req?.qty ?? 0;
    const daysToExpiry = daysBetween(DEMO_TODAY, ing.expires_on);
    const expired = daysToExpiry < 0;
    const usableStockQty = expired ? 0 : ing.stock_qty;
    const shortageQty = Math.max(0, requiredQty - usableStockQty);
    const purchaseQty = roundPurchase(shortageQty, ing.unit);
    const purchaseCost = roundMoney(purchaseQty * ing.unit_price);
    const supplier = supplierMap.get(ing.supplier_id);
    const lowByMin = ing.stock_qty < ing.min_stock;
    const expiringSoon = !expired && daysToExpiry <= 3 && ing.stock_qty > 0;

    let status: StockStatus = "ok";
    if (expired && ing.stock_qty > 0) status = "expired";
    else if (shortageQty > 0) status = "shortage";
    else if (expiringSoon) status = "expiring";
    else if (lowByMin) status = "low";

    const notes: string[] = [];
    if (expired) notes.push("Stock is past its expiry date and excluded from usable inventory.");
    if (expiringSoon) notes.push(`Expires in ${daysToExpiry} day${daysToExpiry === 1 ? "" : "s"} — use first.`);
    if (shortageQty > 0) notes.push(`Short by ${shortageQty.toFixed(2)} ${ing.unit} for the planned menu.`);
    if (lowByMin && shortageQty === 0) notes.push(`Below minimum stock level (${ing.min_stock} ${ing.unit}).`);
    if (shortageQty === 0 && requiredQty > 0 && usableStockQty > 0) {
      notes.push(`Existing stock covers the requirement (${(requiredQty / usableStockQty * 100).toFixed(0)}% of usable stock used). No purchase recommended.`);
    }

    analysis.push({
      id: ing.id,
      name: ing.name,
      category: ing.category,
      unit: ing.unit,
      stockQty: ing.stock_qty,
      usableStockQty,
      unitPrice: ing.unit_price,
      minStock: ing.min_stock,
      supplierId: ing.supplier_id,
      supplierName: supplier?.name ?? "Unassigned",
      leadDays: supplier?.lead_days ?? 2,
      expiresOn: ing.expires_on,
      daysToExpiry,
      requiredQty: Math.round(requiredQty * 100) / 100,
      shortageQty: Math.round(shortageQty * 100) / 100,
      purchaseQty,
      purchaseCost,
      stockValue: roundMoney(ing.stock_qty * ing.unit_price),
      status,
      note: notes.join(" "),
    });
  }

  const statusRank: Record<StockStatus, number> = { shortage: 0, expired: 1, low: 2, expiring: 3, ok: 4 };
  analysis.sort((a, b) => statusRank[a.status] - statusRank[b.status] || b.purchaseCost - a.purchaseCost || a.name.localeCompare(b.name));

  const procurement: ProcurementLine[] = analysis
    .filter((item) => item.shortageQty > 0)
    .map((item) => ({
      ingredientId: item.id,
      name: item.name,
      unit: item.unit,
      qty: item.purchaseQty,
      unitPrice: item.unitPrice,
      cost: item.purchaseCost,
      supplier: item.supplierName,
      leadDays: item.leadDays,
      neededBy: required.get(item.id)?.neededBy ?? from,
      reason:
        item.usableStockQty <= 0 && item.daysToExpiry < 0
          ? "Stock expired — full requirement must be purchased."
          : `Requires ${item.requiredQty.toFixed(2)} ${item.unit}; usable stock ${item.usableStockQty.toFixed(2)} ${item.unit}.`,
    }))
    .sort((a, b) => b.leadDays - a.leadDays || b.cost - a.cost);

  const supplierGroups = new Map<string, { supplierId: string; supplier: string; leadDays: number; items: ProcurementLine[]; subtotal: number }>();
  for (const line of procurement) {
    const ing = analysis.find((item) => item.id === line.ingredientId);
    const sid = ing?.supplierId ?? "unknown";
    const group = supplierGroups.get(sid) ?? {
      supplierId: sid,
      supplier: line.supplier,
      leadDays: line.leadDays,
      items: [],
      subtotal: 0,
    };
    group.items.push(line);
    group.subtotal = roundMoney(group.subtotal + line.cost);
    supplierGroups.set(sid, group);
  }
  const bySupplier = [...supplierGroups.values()].sort((a, b) => b.leadDays - a.leadDays || b.subtotal - a.subtotal);

  const expiring = analysis.filter((item) => item.daysToExpiry >= 0 && item.daysToExpiry <= 3 && item.stockQty > 0).sort((a, b) => a.daysToExpiry - b.daysToExpiry);
  const lowStock = analysis.filter((item) => item.stockQty < item.minStock && item.status !== "expired");
  const counts = { total: analysis.length, ok: 0, low: 0, expiring: 0, shortage: 0, expired: 0 };
  for (const item of analysis) counts[item.status] += 1;

  const notes: string[] = [
    `Requirements are computed from the saved meal plan for ${opts.date ? fmtDate(opts.date) : `the next ${dayList.length} days (${fmtDate(from)} – ${fmtDate(to)})`} across ${MEALS.length} daily services.`,
    "Purchasing is only recommended where the requirement exceeds usable stock. No orders are placed automatically.",
  ];

  return {
    scope: { from, to, days: dayList, includesToday: dayList.includes(DEMO_TODAY) },
    ingredients: analysis,
    procurement,
    bySupplier,
    totalProcurementCost: roundMoney(procurement.reduce((sum, item) => sum + item.cost, 0)),
    expiring,
    lowStock,
    expiringValueAtRisk: roundMoney(expiring.reduce((sum, item) => sum + item.stockValue, 0)),
    counts,
    notes,
  };
}

/** Planned ingredient needs with no stock netting — used by the meal planner impact panel. */
export function ingredientRequirements(
  db: DatabaseSync,
  hotel: Hotel,
  date: string,
  mealType: MealType,
): Array<{ ingredientId: string; name: string; unit: string; category: string; requiredQty: number; stockQty: number; coveragePct: number; cost: number }> {
  const recipes = loadRecipes(db, hotel.id);
  const ingredients: Map<string, Ingredient> = loadIngredients(db, hotel.id);
  const planRows = db
    .prepare("SELECT recipe_id, portions FROM plan_entries WHERE hotel_id = ? AND date = ? AND meal_type = ?")
    .all(hotel.id, date, mealType) as unknown as Array<{ recipe_id: string; portions: number }>;
  const req = new Map<string, number>();
  for (const row of planRows) {
    const recipe = recipes.get(row.recipe_id);
    if (!recipe) continue;
    for (const item of recipe.items) {
      req.set(item.ingredientId, (req.get(item.ingredientId) ?? 0) + item.qty * row.portions);
    }
  }
  return [...req.entries()]
    .map(([ingredientId, qty]) => {
      const ing = ingredients.get(ingredientId);
      if (!ing) return null;
      return {
        ingredientId,
        name: ing.name,
        unit: ing.unit,
        category: ing.category,
        requiredQty: Math.round(qty * 100) / 100,
        stockQty: ing.stock_qty,
        coveragePct: ing.stock_qty > 0 ? Math.round((qty / ing.stock_qty) * 1000) / 10 : 999,
        cost: roundMoney(qty * ing.unit_price),
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .sort((a, b) => b.coveragePct - a.coveragePct || b.cost - a.cost);
}
