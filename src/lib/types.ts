import type { MealType } from "./dates";

export interface Hotel {
  id: string;
  name: string;
  city: string;
  rooms: number;
  scenario_key: string;
  scenario_title: string;
  scenario_note: string;
  daily_budget: number;
  weekly_budget: number;
  buffer_pct: number;
}

export interface UserRow {
  id: string;
  hotel_id: string;
  email: string;
  name: string;
  role: string;
  password_hash: string;
  password_salt: string;
}

export interface Supplier {
  id: string;
  hotel_id: string;
  name: string;
  city: string;
  lead_days: number;
}

export interface Ingredient {
  id: string;
  hotel_id: string;
  name: string;
  category: string;
  unit: string;
  stock_qty: number;
  unit_price: number;
  supplier_id: string;
  expires_on: string;
  min_stock: number;
}

export interface Recipe {
  id: string;
  hotel_id: string;
  name: string;
  meal_type: MealType;
  course: string;
  note: string;
}

export interface RecipeItem {
  recipe_id: string;
  ingredient_id: string;
  qty: number;
}

export interface Service {
  id: string;
  hotel_id: string;
  date: string;
  meal_type: MealType;
  expected_guests: number;
  actual_guests: number | null;
  status: "closed" | "scheduled";
}

export interface ProductionRow {
  id: number;
  hotel_id: string;
  service_id: string;
  date: string;
  meal_type: MealType;
  recipe_id: string;
  guests: number;
  produced: number;
  consumed: number;
  discarded: number;
  source: "history" | "manual";
  note: string | null;
  created_at: string;
}

export interface PlanEntry {
  id: string;
  hotel_id: string;
  date: string;
  meal_type: MealType;
  recipe_id: string;
  guests: number;
  portions: number;
  updated_at: string;
  updated_by: string;
}

export type ProposalKind =
  | "budget_optimization"
  | "production_adjustment"
  | "procurement"
  | "menu_change";

export type ProposalStatus = "pending" | "approved" | "rejected";

export interface ProposalChange {
  recipeId: string;
  recipeName: string;
  fromPortions: number;
  toPortions: number;
  reason: string;
}

export interface ProcurementItem {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  cost: number;
  supplier: string;
}

export type ProposalPayload =
  | {
      date: string;
      mealType: MealType;
      guests: number;
      guestCount?: number;
      budget: number;
      originalCost: number;
      optimizedCost: number;
      savings: number;
      changes: ProposalChange[];
      notes: string[];
    }
  | {
      date: string;
      mealType: MealType;
      changes: ProposalChange[];
    }
  | {
      date: string;
      horizonDays: number;
      items: ProcurementItem[];
      total: number;
    };

export interface Proposal {
  id: string;
  hotel_id: string;
  kind: ProposalKind;
  title: string;
  summary: string;
  why: string;
  payload: string;
  original_cost: number | null;
  optimized_cost: number | null;
  savings: number | null;
  status: ProposalStatus;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  decision_note: string | null;
}

export interface AgentLog {
  id: string;
  hotel_id: string;
  user_id: string;
  question: string;
  tools: string;
  answer: string;
  mode: string;
  created_at: string;
}

export interface ActivityRow {
  id: string;
  hotel_id: string;
  at: string;
  kind: string;
  text: string;
}

export interface SessionRow {
  token_hash: string;
  user_id: string;
  expires_at: number;
  created_at: string;
}
