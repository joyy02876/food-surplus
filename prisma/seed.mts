import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

// FoodWise 2.0 — demo seed for the normalized platform schema.
// Creates ONE hotel with demo users (one per role) plus supporting reference
// data. Everything here is fictional demo data and is clearly labelled as such
// in the app.

const prisma = new PrismaClient();

const TZ = "Asia/Dubai";
const PASSWORD = "foodwise123";

function hash(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const digest = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${digest}`;
}

function todayISO(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function days(offset: number): Date {
  return new Date(`${addDays(todayISO(), offset)}T08:00:00.000Z`);
}

async function main() {
  // Reset the platform tables (child rows first).
  await prisma.auditEvent.deleteMany();
  await prisma.guestForecast.deleteMany();
  await prisma.budgetExpense.deleteMany();
  await prisma.weeklyBudget.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.inventoryItem.deleteMany();
  await prisma.supplierPrice.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.ingredient.deleteMany();
  await prisma.ingredientCategory.deleteMany();
  await prisma.mealService.deleteMany();
  await prisma.kitchen.deleteMany();
  await prisma.user.deleteMany();
  await prisma.hotel.deleteMany();

  const hotel = await prisma.hotel.create({
    data: {
      name: "Marina View Hotel",
      group: "Marina View Hospitality (fictional)",
      location: "Dubai Marina, Dubai",
      timezone: TZ,
      currency: "AED",
    },
  });

  // --- Users (one per role) -------------------------------------------------
  const staff: Array<{ email: string; name: string; role: string }> = [
    { email: "admin@marinaview.demo", name: "Amina Haddad", role: "admin" },
    { email: "fb.manager@marinaview.demo", name: "Omar Rashid", role: "f_and_b_manager" },
    { email: "chef@marinaview.demo", name: "Karim El-Sayed", role: "chef" },
    { email: "kitchen@marinaview.demo", name: "Noora Al Suwaidi", role: "kitchen_manager" },
    { email: "procurement@marinaview.demo", name: "Ravi Menon", role: "procurement" },
  ];
  const passwordHash = hash(PASSWORD);
  for (const person of staff) {
    await prisma.user.create({
      data: { hotelId: hotel.id, email: person.email, name: person.name, role: person.role, passwordHash },
    });
  }

  // --- Kitchens & meal services --------------------------------------------
  const hotKitchen = await prisma.kitchen.create({
    data: { hotelId: hotel.id, name: "Hot Kitchen", location: "Level B1", capacity: 400 },
  });
  const coldKitchen = await prisma.kitchen.create({
    data: { hotelId: hotel.id, name: "Cold & Pastry Kitchen", location: "Level B1", capacity: 200 },
  });

  const breakfast = await prisma.mealService.create({
    data: { hotelId: hotel.id, kitchenId: coldKitchen.id, name: "Breakfast", startTime: "06:30", endTime: "10:30", coversTarget: 180 },
  });
  const lunch = await prisma.mealService.create({
    data: { hotelId: hotel.id, kitchenId: hotKitchen.id, name: "Lunch", startTime: "12:30", endTime: "15:30", coversTarget: 220 },
  });
  const dinner = await prisma.mealService.create({
    data: { hotelId: hotel.id, kitchenId: hotKitchen.id, name: "Dinner", startTime: "19:00", endTime: "22:00", coversTarget: 240 },
  });

  // --- Ingredient categories & ingredients ---------------------------------
  const categoryNames = ["Produce", "Meat & Poultry", "Seafood", "Dry Goods", "Dairy", "Bakery"];
  const categoryIdByName = new Map<string, string>();
  for (const name of categoryNames) {
    const category = await prisma.ingredientCategory.create({ data: { hotelId: hotel.id, name } });
    categoryIdByName.set(name, category.id);
  }

  const ingredients: Array<{
    name: string;
    category: string;
    unit: string;
    currentStock: number;
    parLevel: number;
    reorderPoint: number;
    unitCost: number;
  }> = [
    { name: "Chicken breast", category: "Meat & Poultry", unit: "kg", currentStock: 46, parLevel: 60, reorderPoint: 25, unitCost: 24 },
    { name: "Lamb shoulder", category: "Meat & Poultry", unit: "kg", currentStock: 28, parLevel: 40, reorderPoint: 18, unitCost: 38 },
    { name: "Beef tenderloin", category: "Meat & Poultry", unit: "kg", currentStock: 12, parLevel: 30, reorderPoint: 15, unitCost: 62 },
    { name: "Salmon fillet", category: "Seafood", unit: "kg", currentStock: 9, parLevel: 25, reorderPoint: 12, unitCost: 58 },
    { name: "Prawns", category: "Seafood", unit: "kg", currentStock: 16, parLevel: 25, reorderPoint: 12, unitCost: 47 },
    { name: "Basmati rice", category: "Dry Goods", unit: "kg", currentStock: 18, parLevel: 50, reorderPoint: 20, unitCost: 9 },
    { name: "Dry pasta", category: "Dry Goods", unit: "kg", currentStock: 24, parLevel: 40, reorderPoint: 15, unitCost: 10 },
    { name: "Chickpeas", category: "Dry Goods", unit: "kg", currentStock: 32, parLevel: 40, reorderPoint: 15, unitCost: 8 },
    { name: "Olive oil", category: "Dry Goods", unit: "L", currentStock: 8, parLevel: 30, reorderPoint: 10, unitCost: 30 },
    { name: "Mixed vegetables", category: "Produce", unit: "kg", currentStock: 30, parLevel: 45, reorderPoint: 18, unitCost: 12 },
    { name: "Tomatoes", category: "Produce", unit: "kg", currentStock: 22, parLevel: 40, reorderPoint: 15, unitCost: 7 },
    { name: "Fresh herbs", category: "Produce", unit: "kg", currentStock: 4, parLevel: 12, reorderPoint: 5, unitCost: 18 },
    { name: "Milk", category: "Dairy", unit: "L", currentStock: 40, parLevel: 60, reorderPoint: 25, unitCost: 5 },
    { name: "Butter", category: "Dairy", unit: "kg", currentStock: 11, parLevel: 20, reorderPoint: 8, unitCost: 22 },
    { name: "Arabic bread", category: "Bakery", unit: "kg", currentStock: 20, parLevel: 30, reorderPoint: 10, unitCost: 6 },
  ];

  const ingredientIdByName = new Map<string, string>();
  for (const ing of ingredients) {
    const created = await prisma.ingredient.create({
      data: {
        hotelId: hotel.id,
        categoryId: categoryIdByName.get(ing.category) ?? null,
        name: ing.name,
        unit: ing.unit,
        currentStock: ing.currentStock,
        parLevel: ing.parLevel,
        reorderPoint: ing.reorderPoint,
        unitCost: ing.unitCost,
      },
    });
    ingredientIdByName.set(ing.name, created.id);
  }

  // --- Suppliers & prices ---------------------------------------------------
  const suppliers: Array<{ name: string; contact: string; email: string; phone: string; leadTimeDays: number; rating: number }> = [
    { name: "Gulf Fresh Produce", contact: "Sales desk", email: "orders@gulffresh.demo", phone: "+971 4 000 1111", leadTimeDays: 1, rating: 4.6 },
    { name: "Marina Meats & Poultry", contact: "Ali Khan", email: "ali@marinameats.demo", phone: "+971 4 000 2222", leadTimeDays: 2, rating: 4.3 },
    { name: "Ocean Catch Seafood", contact: "Front office", email: "supply@oceancatch.demo", phone: "+971 4 000 3333", leadTimeDays: 2, rating: 4.1 },
    { name: "Emirates Dry Goods", contact: "Priya Nair", email: "priya@emiratesdry.demo", phone: "+971 4 000 4444", leadTimeDays: 1, rating: 4.5 },
  ];
  for (const s of suppliers) {
    const supplier = await prisma.supplier.create({
      data: { hotelId: hotel.id, name: s.name, contact: s.contact, email: s.email, phone: s.phone, leadTimeDays: s.leadTimeDays, rating: s.rating },
    });
    // Give every supplier a price for each ingredient (demo baseline pricing).
    for (const ing of ingredients) {
      const jitter = 1 + ((s.name.length + ing.name.length) % 7) / 100;
      await prisma.supplierPrice.create({
        data: {
          supplierId: supplier.id,
          ingredientId: ingredientIdByName.get(ing.name)!,
          unitPrice: Math.round(ing.unitCost * jitter * 100) / 100,
          unit: ing.unit,
        },
      });
    }
  }

  // --- Inventory (batches) --------------------------------------------------
  const locations = ["Walk-in chiller", "Dry store", "Freezer", "Prep fridge"];
  let batch = 1;
  for (const ing of ingredients) {
    const low = ["Beef tenderloin", "Salmon fillet", "Basmati rice", "Fresh herbs"].includes(ing.name);
    const quantity = low ? Math.round(ing.reorderPoint * 0.6 * 10) / 10 : ing.currentStock;
    await prisma.inventoryItem.create({
      data: {
        hotelId: hotel.id,
        ingredientId: ingredientIdByName.get(ing.name)!,
        batchCode: `B-${String(batch).padStart(4, "0")}`,
        quantity,
        unit: ing.unit,
        location: locations[batch % locations.length],
        expiresAt: ing.category === "Produce" || ing.category === "Dairy" ? days(3) : days(21),
      },
    });
    batch += 1;
  }

  // --- Stock movements (opening balances) ----------------------------------
  for (const ing of ingredients) {
    await prisma.stockMovement.create({
      data: {
        hotelId: hotel.id,
        ingredientId: ingredientIdByName.get(ing.name)!,
        kitchenId: hotKitchen.id,
        type: "receive",
        quantity: ing.currentStock,
        unit: ing.unit,
        note: "Opening balance (demo seed)",
        occurredAt: days(-1),
      },
    });
  }

  // --- Weekly budgets & expenses -------------------------------------------
  const thisWeek = todayISO();
  const budgetThis = await prisma.weeklyBudget.create({
    data: { hotelId: hotel.id, weekStart: thisWeek, currency: "AED", totalBudget: 42000, foodCostTarget: 0.31, note: "Current week (demo)" },
  });
  const budgetPrev = await prisma.weeklyBudget.create({
    data: { hotelId: hotel.id, weekStart: addDays(thisWeek, -7), currency: "AED", totalBudget: 40000, foodCostTarget: 0.32, note: "Previous week (demo)" },
  });

  const expenses: Array<{ budgetId: string; category: string; description: string; amount: number; offset: number }> = [
    { budgetId: budgetThis.id, category: "Produce", description: "Gulf Fresh Produce delivery", amount: 8400, offset: -1 },
    { budgetId: budgetThis.id, category: "Meat & Poultry", description: "Marina Meats order", amount: 12600, offset: -2 },
    { budgetId: budgetThis.id, category: "Dry Goods", description: "Emirates Dry Goods restock", amount: 5300, offset: -3 },
    { budgetId: budgetPrev.id, category: "Seafood", description: "Ocean Catch delivery", amount: 6900, offset: -6 },
    { budgetId: budgetPrev.id, category: "Dairy", description: "Dairy supplier weekly", amount: 3100, offset: -8 },
  ];
  for (const e of expenses) {
    await prisma.budgetExpense.create({
      data: {
        hotelId: hotel.id,
        budgetId: e.budgetId,
        category: e.category,
        description: e.description,
        amount: e.amount,
        incurredOn: addDays(todayISO(), e.offset),
      },
    });
  }

  // --- Guest forecasts (7 days × 3 services) -------------------------------
  const services = [
    { id: breakfast.id, name: "Breakfast", base: 180 },
    { id: lunch.id, name: "Lunch", base: 220 },
    { id: dinner.id, name: "Dinner", base: 240 },
  ];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(todayISO(), offset);
    for (const svc of services) {
      const wave = 1 + (offset % 3) * 0.03;
      const predicted = Math.round(svc.base * wave);
      await prisma.guestForecast.create({
        data: {
          hotelId: hotel.id,
          mealServiceId: svc.id,
          serviceDate: date,
          mealType: svc.name,
          predictedCovers: predicted,
          actualCovers: offset === 0 ? null : Math.round(predicted * 0.98),
          confidence: 0.86,
          model: "foodwise-heuristic-v1",
        },
      });
    }
  }

  await prisma.auditEvent.create({
    data: { hotelId: hotel.id, action: "seed", entity: "hotel", entityId: hotel.id, detail: "Demo database seeded" },
  });

  console.log("Seeded hotel:", hotel.name, hotel.id);
  console.log("Demo users (password: %s):", PASSWORD);
  for (const person of staff) console.log(`  ${person.role.padEnd(16)} ${person.email}`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
