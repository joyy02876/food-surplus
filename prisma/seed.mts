// FoodWise 2.0 — demo seed
//
// Populates the multi-tenant platform tables with one fictional hotel: users for
// every role, kitchens, meal services, ingredients, suppliers & prices, stock,
// a weekly budget with expenses and a week of guest forecasts. Safe to re-run:
// it clears the platform tables first. The legacy surplus demo (data/db.json) is
// seeded separately by src/lib/store.ts.
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { addDays, startOfWeek, todayISO, weekdayOfISO } from "../src/lib/clock";
import type { Role } from "../src/lib/roles";

const prisma = new PrismaClient();

const DEMO_PASSWORD = "foodwise123";
const CAPACITY = 340; // covers

interface DemoUser {
  email: string;
  name: string;
  role: Role;
}

const USERS: DemoUser[] = [
  { email: "admin@marinaview.demo", name: "Layla Rahman", role: "admin" },
  { email: "fb.manager@marinaview.demo", name: "Amina Haddad", role: "f_and_b_manager" },
  { email: "chef@marinaview.demo", name: "Karim El-Sayed", role: "chef" },
  { email: "kitchen@marinaview.demo", name: "Noora Al Suwaidi", role: "kitchen_manager" },
  { email: "procurement@marinaview.demo", name: "Ravi Menon", role: "procurement" },
];

interface DemoCategory {
  name: string;
  ingredients: { name: string; unit: string; minStock: number; supplier: string; unitPrice: number }[];
}

const CATEGORIES: DemoCategory[] = [
  {
    name: "Meat & Poultry",
    ingredients: [
      { name: "Chicken breast", unit: "kg", minStock: 20, supplier: "Marina Meat & Poultry", unitPrice: 24 },
      { name: "Lamb shoulder", unit: "kg", minStock: 15, supplier: "Marina Meat & Poultry", unitPrice: 38 },
      { name: "Beef tenderloin", unit: "kg", minStock: 12, supplier: "Marina Meat & Poultry", unitPrice: 62 },
    ],
  },
  {
    name: "Seafood",
    ingredients: [
      { name: "Salmon fillet", unit: "kg", minStock: 10, supplier: "Harbour Catch Seafood", unitPrice: 55 },
      { name: "Prawns", unit: "kg", minStock: 8, supplier: "Harbour Catch Seafood", unitPrice: 48 },
    ],
  },
  {
    name: "Produce",
    ingredients: [
      { name: "Mixed vegetables", unit: "kg", minStock: 25, supplier: "Gulf Fresh Produce", unitPrice: 12 },
      { name: "Tomatoes", unit: "kg", minStock: 20, supplier: "Gulf Fresh Produce", unitPrice: 7 },
      { name: "Lemons", unit: "kg", minStock: 10, supplier: "Gulf Fresh Produce", unitPrice: 9 },
    ],
  },
  {
    name: "Dry Goods",
    ingredients: [
      { name: "Basmati rice", unit: "kg", minStock: 30, supplier: "Emirates Dry Goods", unitPrice: 9 },
      { name: "Dry pasta", unit: "kg", minStock: 20, supplier: "Emirates Dry Goods", unitPrice: 10 },
      { name: "Chickpeas", unit: "kg", minStock: 15, supplier: "Emirates Dry Goods", unitPrice: 8 },
    ],
  },
  {
    name: "Dairy & Eggs",
    ingredients: [
      { name: "Butter", unit: "kg", minStock: 8, supplier: "Gulf Fresh Produce", unitPrice: 26 },
      { name: "Cooking cream", unit: "L", minStock: 12, supplier: "Gulf Fresh Produce", unitPrice: 18 },
    ],
  },
  {
    name: "Oils & Condiments",
    ingredients: [
      { name: "Olive oil", unit: "L", minStock: 10, supplier: "Emirates Dry Goods", unitPrice: 30 },
      { name: "Saffron", unit: "kg", minStock: 0.5, supplier: "Emirates Dry Goods", unitPrice: 900 },
    ],
  },
];

const SUPPLIERS: { name: string; contact: string; note: string }[] = [
  { name: "Gulf Fresh Produce", contact: "orders@gulffresh.demo", note: "Produce, dairy — daily delivery before 07:00." },
  { name: "Marina Meat & Poultry", contact: "sales@marinameats.demo", note: "Meat & poultry — chilled chain, HACCP certified." },
  { name: "Harbour Catch Seafood", contact: "hello@harbourcatch.demo", note: "Seafood — catch of the day list every morning." },
  { name: "Emirates Dry Goods", contact: "trade@emiratesdrygoods.demo", note: "Dry goods & condiments — weekly order cut-off Thursday." },
];

const MEAL_SERVICES: { name: string; startTime: string; endTime: string; sortOrder: number; factor: number }[] = [
  { name: "Breakfast", startTime: "06:30", endTime: "10:30", sortOrder: 1, factor: 0.9 },
  { name: "Lunch", startTime: "12:30", endTime: "15:00", sortOrder: 2, factor: 0.62 },
  { name: "Dinner", startTime: "19:00", endTime: "22:00", sortOrder: 3, factor: 0.98 },
];

// Sun → Sat occupancy of the demo hotel.
const OCCUPANCY: Record<string, number> = {
  Sunday: 0.72,
  Monday: 0.78,
  Tuesday: 0.81,
  Wednesday: 0.85,
  Thursday: 0.94,
  Friday: 0.97,
  Saturday: 0.8,
};

function noonUTC(iso: string): Date {
  return new Date(`${iso}T12:00:00.000Z`);
}

async function main() {
  console.log("Clearing platform tables…");
  await prisma.auditEvent.deleteMany();
  await prisma.guestForecast.deleteMany();
  await prisma.budgetExpense.deleteMany();
  await prisma.weeklyBudget.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.inventoryItem.deleteMany();
  await prisma.supplierPrice.deleteMany();
  await prisma.ingredient.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.ingredientCategory.deleteMany();
  await prisma.mealService.deleteMany();
  await prisma.kitchen.deleteMany();
  await prisma.user.deleteMany();
  await prisma.hotel.deleteMany();

  const hotel = await prisma.hotel.create({
    data: {
      name: "Marina View Hotel",
      group: "Marina View Hospitality",
      location: "Dubai Marina, Dubai",
      currency: "AED",
      timezone: "Asia/Dubai",
      isDemo: true,
    },
  });

  const today = todayISO();

  const passwordHash = hashPassword(DEMO_PASSWORD);
  for (const user of USERS) {
    await prisma.user.create({
      data: {
        hotelId: hotel.id,
        email: user.email,
        name: user.name,
        role: user.role,
        passwordHash,
      },
    });
  }

  const mainKitchen = await prisma.kitchen.create({
    data: { hotelId: hotel.id, name: "Main Kitchen", location: "Level B1" },
  });
  const banquetKitchen = await prisma.kitchen.create({
    data: { hotelId: hotel.id, name: "Banquet Kitchen", location: "Level 2" },
  });

  const mealServices = [];
  for (const service of MEAL_SERVICES) {
    mealServices.push(
      await prisma.mealService.create({
        data: {
          hotelId: hotel.id,
          name: service.name,
          startTime: service.startTime,
          endTime: service.endTime,
          sortOrder: service.sortOrder,
        },
      }),
    );
  }

  const suppliers = new Map<string, string>();
  for (const supplier of SUPPLIERS) {
    const created = await prisma.supplier.create({
      data: { hotelId: hotel.id, name: supplier.name, contact: supplier.contact, note: supplier.note },
    });
    suppliers.set(supplier.name, created.id);
  }

  const ingredientIds: { id: string; name: string; unit: string; unitPrice: number }[] = [];
  for (const category of CATEGORIES) {
    const createdCategory = await prisma.ingredientCategory.create({
      data: { hotelId: hotel.id, name: category.name },
    });
    for (const ingredient of category.ingredients) {
      const createdIngredient = await prisma.ingredient.create({
        data: {
          hotelId: hotel.id,
          categoryId: createdCategory.id,
          name: ingredient.name,
          unit: ingredient.unit,
          minStock: ingredient.minStock,
        },
      });
      const supplierId = suppliers.get(ingredient.supplier)!;
      await prisma.supplierPrice.create({
        data: {
          supplierId,
          ingredientId: createdIngredient.id,
          unitPrice: ingredient.unitPrice,
          currency: "AED",
          validFrom: noonUTC(addDays(today, -30)),
          isDemo: true,
        },
      });
      ingredientIds.push({
        id: createdIngredient.id,
        name: ingredient.name,
        unit: ingredient.unit,
        unitPrice: ingredient.unitPrice,
      });
    }
  }

  // Stock in the main kitchen — a few items deliberately sit below their minimum
  // so the inventory and procurement views have something real to surface.
  const lowStock = new Set(["Beef tenderloin", "Salmon fillet", "Saffron", "Butter"]);
  for (const ingredient of ingredientIds) {
    const target = lowStock.has(ingredient.name)
      ? Math.max(0, ingredient.unitPrice > 100 ? 0.2 : 6)
      : 26;
    await prisma.inventoryItem.create({
      data: {
        hotelId: hotel.id,
        kitchenId: mainKitchen.id,
        ingredientId: ingredient.id,
        qtyOnHand: target,
      },
    });
  }

  // Current week budget + expenses.
  const weekStart = startOfWeek(today);
  await prisma.weeklyBudget.create({
    data: {
      hotelId: hotel.id,
      weekStart: noonUTC(weekStart),
      amount: 42000,
      currency: "AED",
      status: "approved",
    },
  });
  await prisma.weeklyBudget.create({
    data: {
      hotelId: hotel.id,
      weekStart: noonUTC(addDays(weekStart, -7)),
      amount: 39500,
      currency: "AED",
      status: "closed",
    },
  });

  const expenses: { category: string; amount: number; note: string }[] = [
    { category: "Produce", amount: 5100, note: "Gulf Fresh Produce — Tuesday order" },
    { category: "Meat & Poultry", amount: 8600, note: "Marina Meat & Poultry — weekend service" },
    { category: "Seafood", amount: 4300, note: "Harbour Catch — catch of the day" },
    { category: "Dry Goods", amount: 3200, note: "Emirates Dry Goods — weekly staples" },
    { category: "Dairy & Eggs", amount: 2100, note: "Gulf Fresh Produce — dairy" },
  ];
  for (const expense of expenses) {
    await prisma.budgetExpense.create({
      data: {
        hotelId: hotel.id,
        weekStart: noonUTC(weekStart),
        category: expense.category,
        amount: expense.amount,
        note: expense.note,
        at: noonUTC(addDays(weekStart, 1)),
      },
    });
  }

  // A week of guest forecasts for every meal service.
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(weekStart, i);
    const weekday = weekdayOfISO(date);
    const occupancy = OCCUPANCY[weekday] ?? 0.8;
    for (let s = 0; s < mealServices.length; s += 1) {
      const factor = MEAL_SERVICES[s].factor;
      await prisma.guestForecast.create({
        data: {
          hotelId: hotel.id,
          mealServiceId: mealServices[s].id,
          date: noonUTC(date),
          occupancy,
          expectedGuests: Math.round(occupancy * CAPACITY * factor),
          source: "demo-pms",
          confidence: 0.72,
        },
      });
    }
  }

  await prisma.auditEvent.create({
    data: {
      hotelId: hotel.id,
      action: "hotel.provisioned",
      entityType: "hotel",
      entityId: hotel.id,
      detail: "Demo hotel created with users, kitchens, suppliers and a week of forecasts.",
    },
  });

  console.log(`Seeded hotel "${hotel.name}" (${hotel.id}).`);
  console.log(`Login with any of these emails and the password "${DEMO_PASSWORD}":`);
  for (const user of USERS) console.log(`  ${user.role.padEnd(16)} ${user.email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
