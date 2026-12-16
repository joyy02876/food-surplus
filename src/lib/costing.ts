import type { DatabaseSync } from "node:sqlite";
import type { Ingredient, Recipe, RecipeItem } from "./types";

export interface RecipeItemCost {
  ingredientId: string;
  name: string;
  category: string;
  unit: string;
  qty: number;
  unitPrice: number;
  cost: number;
}

export interface RecipeWithCost extends Recipe {
  items: RecipeItemCost[];
  costPerPortion: number;
  /** biggest cost driver first */
  topCosts: RecipeItemCost[];
}

export function loadIngredients(db: DatabaseSync, hotelId: string): Map<string, Ingredient> {
  const rows = db
    .prepare("SELECT * FROM ingredients WHERE hotel_id = ? ORDER BY name")
    .all(hotelId) as unknown as Ingredient[];
  return new Map(rows.map((row) => [row.id, row]));
}

export function loadRecipes(db: DatabaseSync, hotelId: string): Map<string, RecipeWithCost> {
  const ingredients = loadIngredients(db, hotelId);
  const recipes = db.prepare("SELECT * FROM recipes WHERE hotel_id = ?").all(hotelId) as unknown as Recipe[];
  const items = db
    .prepare(
      `SELECT ri.recipe_id, ri.ingredient_id, ri.qty
       FROM recipe_items ri JOIN recipes r ON r.id = ri.recipe_id
       WHERE r.hotel_id = ?`,
    )
    .all(hotelId) as unknown as RecipeItem[];
  const byRecipe = new Map<string, RecipeItemCost[]>();
  for (const item of items) {
    const ing = ingredients.get(item.ingredient_id);
    if (!ing) continue;
    const list = byRecipe.get(item.recipe_id) ?? [];
    list.push({
      ingredientId: item.ingredient_id,
      name: ing.name,
      category: ing.category,
      unit: ing.unit,
      qty: item.qty,
      unitPrice: ing.unit_price,
      cost: item.qty * ing.unit_price,
    });
    byRecipe.set(item.recipe_id, list);
  }
  const out = new Map<string, RecipeWithCost>();
  for (const recipe of recipes) {
    const recipeItems = (byRecipe.get(recipe.id) ?? []).sort((a, b) => b.cost - a.cost);
    const costPerPortion = recipeItems.reduce((sum, item) => sum + item.cost, 0);
    out.set(recipe.id, {
      ...recipe,
      items: recipeItems,
      costPerPortion: Math.round(costPerPortion * 100) / 100,
      topCosts: recipeItems.slice(0, 2),
    });
  }
  return out;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function round5(value: number): number {
  return Math.max(5, Math.round(value / 5) * 5);
}

export function ceil5(value: number): number {
  return Math.max(5, Math.ceil(value / 5) * 5);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Ingredient quantities needed to produce `portions` of a recipe. */
export function ingredientNeeds(
  recipe: RecipeWithCost,
  portions: number,
): Map<string, { qty: number; cost: number; name: string; unit: string }> {
  const out = new Map<string, { qty: number; cost: number; name: string; unit: string }>();
  for (const item of recipe.items) {
    const existing = out.get(item.ingredientId);
    if (existing) existing.qty += item.qty * portions;
    else out.set(item.ingredientId, { qty: item.qty * portions, cost: item.cost * portions, name: item.name, unit: item.unit });
  }
  return out;
}
