import type { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import { DEMO_TODAY, MEALS, addDays, dayOfWeek, type MealType } from "./dates";

/** Deterministic PRNG so every fresh database gets identical demo data. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function round5(value: number): number {
  return Math.max(5, Math.round(value / 5) * 5);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

export const HISTORY_START = "2026-11-04";
export const HISTORY_DAYS = 30;
export const SCHEDULED_DAYS = 4;

/** [key, name, category, unit, base price in AED] */
const INGREDIENTS: Array<[string, string, string, string, number]> = [
  ["chicken", "Chicken breast", "Proteins", "kg", 28],
  ["beef", "Beef mince", "Proteins", "kg", 38],
  ["lamb", "Lamb leg", "Proteins", "kg", 52],
  ["salmon", "Salmon fillet", "Proteins", "kg", 64],
  ["eggs", "Eggs", "Proteins", "pcs", 0.65],
  ["turkey", "Turkey rashers", "Proteins", "kg", 34],
  ["prawns", "Prawns", "Proteins", "kg", 58],
  ["chickpeas", "Chickpeas", "Proteins", "kg", 9],
  ["lentils", "Red lentils", "Proteins", "kg", 8],
  ["milk", "Milk", "Dairy", "L", 5.5],
  ["butter", "Butter", "Dairy", "kg", 32],
  ["cheddar", "Cheddar cheese", "Dairy", "kg", 42],
  ["cream", "Cooking cream", "Dairy", "L", 18],
  ["yoghurt", "Greek yoghurt", "Dairy", "kg", 14],
  ["mozzarella", "Mozzarella", "Dairy", "kg", 36],
  ["feta", "Feta", "Dairy", "kg", 28],
  ["labneh", "Labneh", "Dairy", "kg", 16],
  ["tomatoes", "Tomatoes", "Produce", "kg", 7],
  ["cucumber", "Cucumber", "Produce", "kg", 6],
  ["lettuce", "Lettuce", "Produce", "kg", 8],
  ["onions", "Onions", "Produce", "kg", 4.5],
  ["garlic", "Garlic", "Produce", "kg", 14],
  ["potatoes", "Potatoes", "Produce", "kg", 5],
  ["carrots", "Carrots", "Produce", "kg", 5],
  ["peppers", "Bell peppers", "Produce", "kg", 9],
  ["spinach", "Spinach", "Produce", "kg", 11],
  ["mushrooms", "Mushrooms", "Produce", "kg", 16],
  ["lemons", "Lemons", "Produce", "kg", 8],
  ["mint", "Fresh mint", "Produce", "bunch", 2.5],
  ["parsley", "Fresh parsley", "Produce", "bunch", 2.5],
  ["avocado", "Avocado", "Produce", "kg", 22],
  ["bananas", "Bananas", "Produce", "kg", 6.5],
  ["strawberries", "Strawberries", "Produce", "kg", 26],
  ["flour", "Flour", "Grains & Bakery", "kg", 4.5],
  ["rice", "Basmati rice", "Grains & Bakery", "kg", 7],
  ["pasta", "Pasta", "Grains & Bakery", "kg", 8],
  ["oats", "Oats", "Grains & Bakery", "kg", 9],
  ["bread", "Bread loaves", "Grains & Bakery", "loaf", 6.5],
  ["croissants", "Croissants", "Grains & Bakery", "pcs", 1.8],
  ["pancake_mix", "Pancake mix", "Grains & Bakery", "kg", 12],
  ["burger_buns", "Burger buns", "Grains & Bakery", "pcs", 1.2],
  ["tortillas", "Tortilla wraps", "Grains & Bakery", "pcs", 1.5],
  ["quinoa", "Quinoa", "Grains & Bakery", "kg", 22],
  ["olive_oil", "Olive oil", "Pantry", "L", 32],
  ["sunflower_oil", "Sunflower oil", "Pantry", "L", 14],
  ["sugar", "Sugar", "Pantry", "kg", 4.5],
  ["honey", "Honey", "Pantry", "kg", 38],
  ["maple", "Maple syrup", "Pantry", "L", 46],
  ["saffron", "Saffron", "Pantry", "g", 22],
  ["cumin", "Cumin", "Pantry", "kg", 34],
  ["paprika", "Paprika", "Pantry", "kg", 26],
  ["tomato_paste", "Tomato paste", "Pantry", "kg", 12],
  ["black_pepper", "Black pepper", "Pantry", "kg", 48],
  ["salt", "Salt", "Pantry", "kg", 2.5],
  ["vanilla", "Vanilla essence", "Pantry", "L", 60],
  ["baking_powder", "Baking powder", "Pantry", "kg", 12],
  ["chocolate", "Chocolate chips", "Pantry", "kg", 28],
  ["coffee", "Coffee beans", "Beverages", "kg", 68],
  ["tea", "Tea bags", "Beverages", "pcs", 0.4],
  ["orange_juice", "Orange juice", "Beverages", "L", 7],
];

interface CatalogRecipe {
  name: string;
  meal: MealType;
  course: string;
  rate: number;
  items: Array<[string, number]>;
}

/** Per-guest consumption rate is an approximate historical average; quantities are per portion. */
const RECIPES: Record<string, CatalogRecipe> = {
  pancakes: {
    name: "Pancakes with maple syrup",
    meal: "Breakfast",
    course: "Main",
    rate: 0.55,
    items: [["pancake_mix", 0.09], ["milk", 0.08], ["eggs", 0.5], ["butter", 0.012], ["maple", 0.02], ["sugar", 0.01]],
  },
  farmhouse_eggs: {
    name: "Farmhouse scrambled eggs",
    meal: "Breakfast",
    course: "Main",
    rate: 0.6,
    items: [["eggs", 2], ["butter", 0.015], ["milk", 0.03], ["bread", 0.06], ["parsley", 0.02]],
  },
  eggs_benedict: {
    name: "Eggs Benedict",
    meal: "Breakfast",
    course: "Main",
    rate: 0.3,
    items: [["eggs", 1.5], ["turkey", 0.05], ["bread", 0.06], ["butter", 0.02], ["lemons", 0.03]],
  },
  oatmeal: {
    name: "Oatmeal with banana & honey",
    meal: "Breakfast",
    course: "Main",
    rate: 0.35,
    items: [["oats", 0.07], ["milk", 0.15], ["bananas", 0.12], ["honey", 0.02]],
  },
  croissant_basket: {
    name: "Croissant basket",
    meal: "Breakfast",
    course: "Side",
    rate: 0.5,
    items: [["croissants", 1.5], ["butter", 0.012]],
  },
  yoghurt_bowl: {
    name: "Greek yoghurt & strawberries",
    meal: "Breakfast",
    course: "Side",
    rate: 0.45,
    items: [["yoghurt", 0.15], ["strawberries", 0.06], ["honey", 0.015]],
  },
  avocado_toast: {
    name: "Avocado toast",
    meal: "Breakfast",
    course: "Main",
    rate: 0.3,
    items: [["bread", 0.06], ["avocado", 0.12], ["eggs", 0.5], ["lemons", 0.02]],
  },
  chicken_wrap: {
    name: "Grilled chicken wrap",
    meal: "Lunch",
    course: "Main",
    rate: 0.55,
    items: [["tortillas", 1], ["chicken", 0.14], ["lettuce", 0.03], ["tomatoes", 0.04], ["garlic", 0.004], ["olive_oil", 0.008]],
  },
  beef_burger: {
    name: "Beef burger & potato wedges",
    meal: "Lunch",
    course: "Main",
    rate: 0.45,
    items: [["burger_buns", 1], ["beef", 0.15], ["cheddar", 0.03], ["lettuce", 0.02], ["tomatoes", 0.03], ["potatoes", 0.1], ["sunflower_oil", 0.01]],
  },
  lentil_soup: {
    name: "Red lentil soup",
    meal: "Lunch",
    course: "Starter",
    rate: 0.5,
    items: [["lentils", 0.08], ["onions", 0.05], ["carrots", 0.04], ["olive_oil", 0.006], ["cumin", 0.002], ["tomato_paste", 0.015]],
  },
  caesar: {
    name: "Chicken caesar salad",
    meal: "Lunch",
    course: "Starter",
    rate: 0.4,
    items: [["lettuce", 0.12], ["chicken", 0.07], ["cheddar", 0.02], ["bread", 0.03], ["olive_oil", 0.01], ["lemons", 0.03]],
  },
  margherita: {
    name: "Margherita pizza",
    meal: "Lunch",
    course: "Main",
    rate: 0.5,
    items: [["flour", 0.12], ["tomato_paste", 0.05], ["mozzarella", 0.09], ["olive_oil", 0.01], ["tomatoes", 0.05]],
  },
  salmon_quinoa: {
    name: "Salmon with quinoa",
    meal: "Lunch",
    course: "Main",
    rate: 0.3,
    items: [["salmon", 0.14], ["quinoa", 0.06], ["spinach", 0.06], ["olive_oil", 0.008], ["lemons", 0.04]],
  },
  chickpea_curry: {
    name: "Chickpea & spinach curry",
    meal: "Lunch",
    course: "Main",
    rate: 0.45,
    items: [["chickpeas", 0.12], ["spinach", 0.07], ["onions", 0.04], ["tomatoes", 0.06], ["rice", 0.08], ["sunflower_oil", 0.01], ["paprika", 0.002]],
  },
  saffron_rice: {
    name: "Saffron rice",
    meal: "Dinner",
    course: "Side",
    rate: 0.6,
    items: [["rice", 0.11], ["saffron", 0.08], ["butter", 0.01], ["onions", 0.02]],
  },
  lamb_biryani: {
    name: "Lamb biryani",
    meal: "Dinner",
    course: "Main",
    rate: 0.45,
    items: [["lamb", 0.15], ["rice", 0.12], ["yoghurt", 0.04], ["onions", 0.06], ["cumin", 0.003], ["paprika", 0.002], ["saffron", 0.12]],
  },
  roast_chicken: {
    name: "Roast chicken & potatoes",
    meal: "Dinner",
    course: "Main",
    rate: 0.5,
    items: [["chicken", 0.2], ["potatoes", 0.16], ["garlic", 0.01], ["olive_oil", 0.015], ["paprika", 0.002], ["lemons", 0.03]],
  },
  pasta_primavera: {
    name: "Pasta primavera",
    meal: "Dinner",
    course: "Main",
    rate: 0.4,
    items: [["pasta", 0.1], ["tomatoes", 0.07], ["peppers", 0.05], ["mushrooms", 0.05], ["olive_oil", 0.012], ["cream", 0.03], ["garlic", 0.004]],
  },
  grilled_veg: {
    name: "Grilled vegetable medley",
    meal: "Dinner",
    course: "Side",
    rate: 0.5,
    items: [["peppers", 0.08], ["carrots", 0.06], ["onions", 0.05], ["olive_oil", 0.01], ["salt", 0.002]],
  },
  prawn_linguine: {
    name: "Prawn linguine",
    meal: "Dinner",
    course: "Main",
    rate: 0.35,
    items: [["prawns", 0.12], ["pasta", 0.1], ["cream", 0.04], ["garlic", 0.01], ["parsley", 0.015], ["olive_oil", 0.012]],
  },
  brownie: {
    name: "Chocolate brownie",
    meal: "Dinner",
    course: "Dessert",
    rate: 0.4,
    items: [["flour", 0.05], ["chocolate", 0.04], ["butter", 0.04], ["sugar", 0.05], ["eggs", 0.5], ["vanilla", 0.002]],
  },
  fruit_platter: {
    name: "Fresh fruit platter",
    meal: "Dinner",
    course: "Dessert",
    rate: 0.35,
    items: [["bananas", 0.1], ["strawberries", 0.07], ["mint", 0.01]],
  },
};

const SUPPLIER_POOL = [
  "Gulf Coast Provisions",
  "Emirates Farm Direct",
  "Cedar & Co. Wholesale",
  "Marina Cold Chain",
  "Desert Harvest Supplies",
  "Al Safa Dairy Distributors",
];

interface HotelSpec {
  id: string;
  name: string;
  city: string;
  rooms: number;
  scenarioKey: string;
  scenarioTitle: string;
  scenarioNote: string;
  seed: number;
  menu: Record<MealType, string[]>;
  baseGuests: Record<MealType, number>;
  /** index 0 = Sunday … 6 = Saturday */
  weekdayMult: number[];
  priceMult: number;
  budgetFactor: number;
  habitBase: Record<MealType, number>;
  habitSpecial: Record<string, number>;
  overBase: Record<MealType, number>;
  overSpecial: Record<string, number>;
  discardShare: Record<MealType, number>;
  expiringSoon: string[];
  lowStock: string[];
  user: { email: string; name: string; role: string; password: string };
}

const HOTELS: HotelSpec[] = [
  {
    id: "h-alnoor",
    name: "Al Noor Grand Hotel",
    city: "Dubai",
    rooms: 320,
    scenarioKey: "overproduction",
    scenarioTitle: "Breakfast overproduction",
    scenarioNote: "Repeated breakfast overproduction, especially pancakes and eggs.",
    seed: 101,
    menu: {
      Breakfast: ["pancakes", "farmhouse_eggs", "eggs_benedict", "oatmeal", "croissant_basket", "yoghurt_bowl"],
      Lunch: ["chicken_wrap", "beef_burger", "lentil_soup", "caesar", "margherita", "salmon_quinoa"],
      Dinner: ["saffron_rice", "lamb_biryani", "roast_chicken", "pasta_primavera", "grilled_veg", "brownie"],
    },
    baseGuests: { Breakfast: 250, Lunch: 165, Dinner: 235 },
    weekdayMult: [0.94, 0.9, 0.95, 0.98, 1.02, 1.16, 1.09],
    priceMult: 1.0,
    budgetFactor: 1.07,
    habitBase: { Breakfast: 1.3, Lunch: 1.16, Dinner: 1.2 },
    habitSpecial: { pancakes: 1.46, farmhouse_eggs: 1.42, eggs_benedict: 1.36 },
    overBase: { Breakfast: 1.24, Lunch: 1.15, Dinner: 1.17 },
    overSpecial: { pancakes: 1.52, farmhouse_eggs: 1.46, eggs_benedict: 1.4 },
    discardShare: { Breakfast: 0.84, Lunch: 0.72, Dinner: 0.74 },
    expiringSoon: ["strawberries", "milk"],
    lowStock: ["eggs"],
    user: {
      email: "manager@alnoor.foodwise.demo",
      name: "Layla Mansour",
      role: "Food & Beverage Manager",
      password: "alnoor-demo",
    },
  },
  {
    id: "h-marina",
    name: "Marina Pearl Resort",
    city: "Dubai",
    rooms: 180,
    scenarioKey: "volatile",
    scenarioTitle: "Fluctuating occupancy",
    scenarioNote: "Occupancy swings sharply between weekdays and weekends, making demand harder to forecast.",
    seed: 202,
    menu: {
      Breakfast: ["pancakes", "oatmeal", "croissant_basket", "yoghurt_bowl", "avocado_toast"],
      Lunch: ["chicken_wrap", "lentil_soup", "margherita", "salmon_quinoa", "chickpea_curry"],
      Dinner: ["saffron_rice", "pasta_primavera", "grilled_veg", "prawn_linguine", "brownie", "fruit_platter"],
    },
    baseGuests: { Breakfast: 125, Lunch: 95, Dinner: 115 },
    weekdayMult: [0.85, 0.72, 0.8, 0.92, 1.05, 1.3, 1.38],
    priceMult: 1.04,
    budgetFactor: 1.0,
    habitBase: { Breakfast: 1.12, Lunch: 1.12, Dinner: 1.14 },
    habitSpecial: { pasta_primavera: 1.24, brownie: 1.22 },
    overBase: { Breakfast: 1.13, Lunch: 1.12, Dinner: 1.15 },
    overSpecial: { pasta_primavera: 1.28, brownie: 1.26 },
    discardShare: { Breakfast: 0.76, Lunch: 0.68, Dinner: 0.7 },
    expiringSoon: ["salmon", "avocado", "spinach"],
    lowStock: ["cream", "tortillas"],
    user: {
      email: "manager@marina.foodwise.demo",
      name: "Omar Haddad",
      role: "Operations Manager",
      password: "marina-demo",
    },
  },
  {
    id: "h-desert",
    name: "Desert Bloom Retreat",
    city: "UAE",
    rooms: 90,
    scenarioKey: "budget",
    scenarioTitle: "Tight food budget",
    scenarioNote: "Thin margins, rising ingredient prices and stock expiry pressure.",
    seed: 303,
    menu: {
      Breakfast: ["pancakes", "farmhouse_eggs", "oatmeal", "croissant_basket", "yoghurt_bowl"],
      Lunch: ["chicken_wrap", "beef_burger", "lentil_soup", "caesar", "salmon_quinoa"],
      Dinner: ["saffron_rice", "lamb_biryani", "pasta_primavera", "grilled_veg", "fruit_platter"],
    },
    baseGuests: { Breakfast: 82, Lunch: 58, Dinner: 72 },
    weekdayMult: [0.9, 0.86, 0.92, 0.96, 1.0, 1.08, 1.06],
    priceMult: 1.12,
    budgetFactor: 0.84,
    habitBase: { Breakfast: 1.3, Lunch: 1.26, Dinner: 1.3 },
    habitSpecial: { pancakes: 1.38, farmhouse_eggs: 1.36 },
    overBase: { Breakfast: 1.24, Lunch: 1.2, Dinner: 1.24 },
    overSpecial: { pancakes: 1.4, farmhouse_eggs: 1.38 },
    discardShare: { Breakfast: 0.82, Lunch: 0.74, Dinner: 0.76 },
    expiringSoon: ["cream", "strawberries", "spinach", "salmon"],
    lowStock: ["chicken", "rice", "tomatoes", "eggs"],
    user: {
      email: "manager@desert.foodwise.demo",
      name: "Noura Al Suwaidi",
      role: "General Manager",
      password: "desert-demo",
    },
  },
];

// Stock cover in days of average usage. Perishables are sized around the 4-day
// planning horizon so some items are covered and a realistic subset falls short.
const COVER_RANGE: Record<string, [number, number]> = {
  Produce: [3.7, 5.6],
  Dairy: [3.9, 5.8],
  Proteins: [3.8, 5.6],
  "Grains & Bakery": [5.5, 9],
  Pantry: [8, 14],
  Beverages: [5.5, 10],
};

const SUPPLIER_BY_CATEGORY: Record<string, number> = {
  Proteins: 0,
  Dairy: 1,
  Produce: 2,
  "Grains & Bakery": 3,
  Pantry: 4,
  Beverages: 3,
};

// Random expiry windows start after the 3-day "expiring soon" alert horizon; only the
// hotel's designated expiringSoon items fall inside it.
const EXPIRY_RANGE: Record<string, [number, number]> = {
  Produce: [4, 8],
  Dairy: [4, 9],
  Proteins: [4, 9],
  "Grains & Bakery": [25, 70],
  Pantry: [30, 120],
  Beverages: [20, 60],
};

export function seedDatabase(db: DatabaseSync): void {
  const insHotel = db.prepare(
    "INSERT INTO hotels (id, name, city, rooms, scenario_key, scenario_title, scenario_note, daily_budget, weekly_budget, buffer_pct) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const insUser = db.prepare(
    "INSERT INTO users (id, hotel_id, email, name, role, password_hash, password_salt) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insHotelSetup = db.prepare("INSERT OR IGNORE INTO hotel_setup (hotel_id, completed_at) VALUES (?, ?)");
  const insSupplier = db.prepare("INSERT INTO suppliers (id, hotel_id, name, city, lead_days) VALUES (?, ?, ?, ?, ?)");
  const insIngredient = db.prepare(
    "INSERT INTO ingredients (id, hotel_id, name, category, unit, stock_qty, unit_price, supplier_id, expires_on, min_stock) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const updIngredient = db.prepare(
    "UPDATE ingredients SET stock_qty = ?, expires_on = ?, min_stock = ? WHERE id = ?",
  );
  const insRecipe = db.prepare("INSERT INTO recipes (id, hotel_id, name, meal_type, course, note) VALUES (?, ?, ?, ?, ?, ?)");
  const insRecipeItem = db.prepare("INSERT INTO recipe_items (recipe_id, ingredient_id, qty) VALUES (?, ?, ?)");
  const insService = db.prepare(
    "INSERT INTO services (id, hotel_id, date, meal_type, expected_guests, actual_guests, status) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insProduction = db.prepare(
    "INSERT INTO production (hotel_id, service_id, date, meal_type, recipe_id, guests, produced, consumed, discarded, source, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'history', NULL, ?)",
  );
  const insPlan = db.prepare(
    "INSERT INTO plan_entries (id, hotel_id, date, meal_type, recipe_id, guests, portions, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const updBudget = db.prepare("UPDATE hotels SET daily_budget = ?, weekly_budget = ? WHERE id = ?");

  for (const hotel of HOTELS) {
    const rng = mulberry32(hotel.seed);
    const hid = hotel.id;
    const mealIndex: Record<MealType, number> = { Breakfast: 0, Lunch: 1, Dinner: 2 };

    const [userSalt, userId] = [crypto.randomBytes(16).toString("hex"), `usr-${hotel.scenarioKey}`];
    insUser.run(
      userId,
      hid,
      hotel.user.email,
      hotel.user.name,
      hotel.user.role,
      hashPassword(hotel.user.password, userSalt),
      userSalt,
    );

    const supplierNames = Array.from({ length: 5 }, (_, i) => SUPPLIER_POOL[(i + hotel.seed) % SUPPLIER_POOL.length]);
    const supplierIds = supplierNames.map((name, i) => {
      const sid = `${hid}:sup-${i + 1}`;
      insSupplier.run(sid, hid, name, hotel.city, 1 + ((i + hotel.seed) % 3));
      return sid;
    });

    const priceByKey = new Map<string, number>();
    INGREDIENTS.forEach(([key, name, category, unit, basePrice]) => {
      const producePressure = hotel.scenarioKey === "budget" && category === "Produce" ? 1.07 : 1;
      const price = round(basePrice * hotel.priceMult * producePressure * (0.97 + rng() * 0.06), 2);
      priceByKey.set(key, price);
      insIngredient.run(
        `${hid}:ing:${key}`,
        hid,
        name,
        category,
        unit,
        // provisional stock values — replaced after usage is known
        0,
        price,
        supplierIds[SUPPLIER_BY_CATEGORY[category] ?? 0],
        addDays(DEMO_TODAY, 30),
        0,
      );
    });

    const recipeCost = new Map<string, number>();
    for (const meal of MEALS) {
      for (const key of hotel.menu[meal]) {
        const cat = RECIPES[key];
        const rid = `${hid}:rec:${key}`;
        insRecipe.run(rid, hid, cat.name, meal, cat.course, `House recipe — ${cat.course.toLowerCase()} served at ${meal.toLowerCase()}.`);
        let cost = 0;
        for (const [ingKey, qty] of cat.items) {
          insRecipeItem.run(rid, `${hid}:ing:${ingKey}`, qty);
          cost += qty * (priceByKey.get(ingKey) ?? 0);
        }
        recipeCost.set(rid, cost);
      }
    }

    const guestsFor = (dayIndex: number, meal: MealType, noisy: boolean): number => {
      const date = addDays(HISTORY_START, dayIndex);
      const wd = dayOfWeek(date);
      const mi = mealIndex[meal];
      let guests = hotel.baseGuests[meal] * hotel.weekdayMult[wd];
      if (hotel.scenarioKey === "volatile") {
        guests *= 1 + 0.12 * Math.sin(dayIndex / 2.2 + mi * 1.7);
        if (noisy) guests *= 1 + (rng() - 0.5) * 0.18;
      } else if (hotel.scenarioKey === "budget") {
        guests *= 1 - 0.0025 * dayIndex;
        if (noisy) guests *= 1 + (rng() - 0.5) * 0.1;
      } else if (noisy) {
        guests *= 1 + (rng() - 0.5) * 0.05;
      }
      return Math.max(20, Math.round(guests));
    };

    const needByIngredient = new Map<string, number>();

    // ---- 30 closed days of history + 4 scheduled days (today → today+3) ----
    for (let i = 0; i < HISTORY_DAYS + SCHEDULED_DAYS; i += 1) {
      const date = addDays(HISTORY_START, i);
      const isClosed = i < HISTORY_DAYS;
      for (const meal of MEALS) {
        const guests = guestsFor(i, meal, isClosed);
        const serviceId = `${hid}:svc:${date}:${meal}`;
        const expected = isClosed ? Math.max(10, Math.round(guests * (1 + (rng() - 0.5) * 0.08))) : guests;
        insService.run(serviceId, hid, date, meal, expected, isClosed ? guests : null, isClosed ? "closed" : "scheduled");
        if (!isClosed) continue;

        hotel.menu[meal].forEach((key, recipeIndex) => {
          const cat = RECIPES[key];
          const rid = `${hid}:rec:${key}`;
          const variation = 1 + (rng() - 0.5) * (hotel.scenarioKey === "volatile" ? 0.2 : 0.12);
          const consumed = Math.max(2, Math.round(guests * cat.rate * variation));
          let over: number;
          if (hotel.overSpecial[key] !== undefined) {
            over = hotel.overSpecial[key] + (rng() - 0.5) * 0.06;
          } else {
            over = hotel.overBase[meal] + (rng() - 0.5) * 0.08;
            if (hotel.scenarioKey === "volatile") over += 0.07 * Math.sin(i * 0.8 + recipeIndex);
            if (hotel.scenarioKey === "budget" && (dayOfWeek(date) === 5 || dayOfWeek(date) === 6)) over += 0.05;
            over = clamp(over, 1.04, 1.5);
          }
          const produced = Math.max(5, Math.ceil((consumed * over) / 5) * 5);
          const surplusPortions = produced - consumed;
          const share = clamp(hotel.discardShare[meal] + (rng() - 0.5) * 0.12, 0.45, 0.95);
          // Discarded food is an adjusted portion of surplus; the rest stays recorded as usable surplus.
          const discarded = surplusPortions <= 1 ? surplusPortions : Math.max(1, Math.round(surplusPortions * share));
          insProduction.run(
            hid,
            serviceId,
            date,
            meal,
            rid,
            guests,
            produced,
            consumed,
            discarded,
            `${date}T20:30:00.000Z`,
          );
          for (const [ingKey, qty] of cat.items) {
            needByIngredient.set(ingKey, (needByIngredient.get(ingKey) ?? 0) + produced * qty);
          }
        });
      }
    }

    // ---- stock, minimum levels and expiry dates derived from real usage ----
    for (const [key, , category, unit] of INGREDIENTS) {
      const dailyNeed = (needByIngredient.get(key) ?? 1) / HISTORY_DAYS;
      const [coverMin, coverMax] = COVER_RANGE[category];
      let cover = coverMin + rng() * (coverMax - coverMin);
      if (hotel.lowStock.includes(key)) cover = 0.35 + rng() * 0.35;
      if (hotel.expiringSoon.includes(key)) cover = 4.5 + rng() * 1.0;
      const wholeUnit = unit === "pcs" || unit === "loaf" || unit === "bunch";
      const toUnit = (value: number, minValue: number) =>
        wholeUnit ? Math.max(minValue, Math.ceil(value)) : Math.max(minValue, round(value, 1));
      const stock = toUnit(dailyNeed * cover, 1);
      const minStock = toUnit(dailyNeed * 5, 1);
      let expiryDays: number;
      if (hotel.expiringSoon.includes(key)) {
        expiryDays = 1 + (INGREDIENTS.findIndex((row) => row[0] === key) % 2);
      } else {
        const [eMin, eMax] = EXPIRY_RANGE[category];
        expiryDays = eMin + Math.floor(rng() * (eMax - eMin + 1));
      }
      updIngredient.run(stock, addDays(DEMO_TODAY, expiryDays), minStock, `${hid}:ing:${key}`);
    }

    // ---- baseline plan for today → today+3, set at kitchen-habit levels ----
    let plannedDayCostTotal = 0;
    let plannedDayCount = 0;
    for (let i = HISTORY_DAYS; i < HISTORY_DAYS + SCHEDULED_DAYS; i += 1) {
      const date = addDays(HISTORY_START, i);
      let dayCost = 0;
      for (const meal of MEALS) {
        const guests = guestsFor(i, meal, false);
        for (const key of hotel.menu[meal]) {
          const cat = RECIPES[key];
          const rid = `${hid}:rec:${key}`;
          const habit = (hotel.habitSpecial[key] ?? hotel.habitBase[meal]) + (rng() - 0.5) * 0.05;
          const portions = round5(guests * cat.rate * habit);
          insPlan.run(`plan-${hid}-${date}-${meal}-${key}`, hid, date, meal, rid, guests, portions, "2026-12-03T17:00:00.000Z", "Kitchen habit baseline");
          dayCost += portions * (recipeCost.get(rid) ?? 0);
        }
      }
      plannedDayCostTotal += dayCost;
      plannedDayCount += 1;
    }

    const avgDaily = plannedDayCostTotal / plannedDayCount;
    const dailyBudget = Math.round((avgDaily * hotel.budgetFactor) / 50) * 50;
    insHotel.run(
      hid,
      hotel.name,
      hotel.city,
      hotel.rooms,
      hotel.scenarioKey,
      hotel.scenarioTitle,
      hotel.scenarioNote,
      dailyBudget,
      dailyBudget * 7,
      0.06,
    );
    updBudget.run(dailyBudget, dailyBudget * 7, hid);
    insHotelSetup.run(hid, "2026-12-03T00:00:00.000Z");
  }
}

export const DEMO_ACCOUNTS = HOTELS.map((h) => ({
  hotel: h.name,
  city: h.city,
  rooms: h.rooms,
  scenario: h.scenarioTitle,
  scenarioNote: h.scenarioNote,
  email: h.user.email,
  password: h.user.password,
  name: h.user.name,
  role: h.user.role,
}));
