import type {
  Activity,
  DB,
  Dish,
  Ingredient,
  PrepDecision,
  RedistributionRequest,
  RequestEvent,
  Service,
  SurplusRecord,
  Weekday,
} from "./types";
import { addDays, todayISO, weekdayOfISO } from "./clock";

// The demo is anchored on the real "today" so it never goes stale: history is
// generated for the most recent four weeks and tonight's service is always the
// current date.
const SERVICE_WEEKDAYS: Weekday[] = ["Wednesday", "Thursday", "Friday", "Saturday"];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ingredients: Ingredient[] = [
  { id: "ing-chicken", name: "Chicken breast", unit: "kg", unitCost: 24, stock: 46 },
  { id: "ing-lamb", name: "Lamb shoulder", unit: "kg", unitCost: 38, stock: 28 },
  { id: "ing-basmati", name: "Basmati rice", unit: "kg", unitCost: 9, stock: 18 },
  { id: "ing-vegetables", name: "Mixed vegetables", unit: "kg", unitCost: 12, stock: 30 },
  { id: "ing-pasta", name: "Dry pasta", unit: "kg", unitCost: 10, stock: 24 },
  { id: "ing-chickpeas", name: "Chickpeas", unit: "kg", unitCost: 8, stock: 32 },
  { id: "ing-oil", name: "Olive oil", unit: "L", unitCost: 30, stock: 8 },
];

const dishes: Dish[] = [
  {
    id: "grilled-chicken",
    name: "Grilled chicken",
    category: "Main",
    costPerPortion: 19.5,
    kgPerPortion: 0.32,
    recipe: [
      { ingredientId: "ing-chicken", qty: 0.22 },
      { ingredientId: "ing-oil", qty: 0.01 },
    ],
    habitByWeekday: {
      Monday: 110,
      Tuesday: 115,
      Wednesday: 120,
      Thursday: 125,
      Friday: 130,
      Saturday: 135,
      Sunday: 125,
    },
  },
  {
    id: "lamb-biryani",
    name: "Lamb biryani",
    category: "Main",
    costPerPortion: 24,
    kgPerPortion: 0.34,
    recipe: [
      { ingredientId: "ing-lamb", qty: 0.18 },
      { ingredientId: "ing-basmati", qty: 0.09 },
      { ingredientId: "ing-oil", qty: 0.01 },
    ],
    habitByWeekday: {
      Monday: 85,
      Tuesday: 88,
      Wednesday: 90,
      Thursday: 95,
      Friday: 100,
      Saturday: 105,
      Sunday: 95,
    },
  },
  {
    id: "pasta-primavera",
    name: "Pasta primavera",
    category: "Main",
    costPerPortion: 11.5,
    kgPerPortion: 0.28,
    recipe: [
      { ingredientId: "ing-pasta", qty: 0.09 },
      { ingredientId: "ing-vegetables", qty: 0.12 },
      { ingredientId: "ing-oil", qty: 0.008 },
    ],
    habitByWeekday: {
      Monday: 70,
      Tuesday: 72,
      Wednesday: 75,
      Thursday: 80,
      Friday: 85,
      Saturday: 90,
      Sunday: 80,
    },
  },
  {
    id: "saffron-rice",
    name: "Saffron rice",
    category: "Side",
    costPerPortion: 5.2,
    kgPerPortion: 0.26,
    recipe: [
      { ingredientId: "ing-basmati", qty: 0.1 },
      { ingredientId: "ing-oil", qty: 0.004 },
    ],
    habitByWeekday: {
      Monday: 130,
      Tuesday: 132,
      Wednesday: 135,
      Thursday: 135,
      Friday: 300,
      Saturday: 150,
      Sunday: 140,
    },
  },
  {
    id: "roasted-vegetables",
    name: "Roasted vegetables",
    category: "Side",
    costPerPortion: 6.8,
    kgPerPortion: 0.22,
    recipe: [
      { ingredientId: "ing-vegetables", qty: 0.19 },
      { ingredientId: "ing-oil", qty: 0.006 },
    ],
    habitByWeekday: {
      Monday: 125,
      Tuesday: 125,
      Wednesday: 125,
      Thursday: 260,
      Friday: 130,
      Saturday: 140,
      Sunday: 130,
    },
  },
  {
    id: "mezze-platter",
    name: "Mezze platter",
    category: "Starter",
    costPerPortion: 8.4,
    kgPerPortion: 0.25,
    recipe: [
      { ingredientId: "ing-chickpeas", qty: 0.07 },
      { ingredientId: "ing-vegetables", qty: 0.08 },
      { ingredientId: "ing-oil", qty: 0.012 },
    ],
    habitByWeekday: {
      Monday: 90,
      Tuesday: 92,
      Wednesday: 90,
      Thursday: 95,
      Friday: 100,
      Saturday: 105,
      Sunday: 95,
    },
  },
];

const RATES: Record<string, number> = {
  "grilled-chicken": 0.52,
  "lamb-biryani": 0.36,
  "pasta-primavera": 0.28,
  "saffron-rice": 0.5,
  "roasted-vegetables": 0.44,
  "mezze-platter": 0.38,
};

/** The most recent four weeks of service dates (Wed–Sat), ascending. */
function historyDates(today: string): string[] {
  const dates: string[] = [];
  for (let i = 1; i <= 28; i += 1) {
    const date = addDays(today, -i);
    if (SERVICE_WEEKDAYS.includes(weekdayOfISO(date))) dates.push(date);
  }
  return dates.reverse();
}

function at(date: string, time: string): string {
  return `${date}T${time}:00.000Z`;
}

function buildServices(rng: () => number): Service[] {
  const today = todayISO();
  const dates = historyDates(today);
  const services: Service[] = [];
  let seq = 0;

  for (const date of dates) {
    seq += 1;
    const weekday = weekdayOfISO(date);
    const guests = 198 + Math.round(rng() * 56);
    const prepared: Record<string, number> = {};
    const consumed: Record<string, number> = {};

    for (const dish of dishes) {
      const habit = dish.habitByWeekday[weekday];
      prepared[dish.id] = Math.round(habit * (0.97 + rng() * 0.06));
      consumed[dish.id] = Math.round(guests * RATES[dish.id] * (0.96 + rng() * 0.08));
    }

    services.push({
      id: `svc-${date.replaceAll("-", "")}`,
      date,
      weekday,
      serviceType: "Dinner",
      expectedGuests: Math.round(guests * 1.02),
      actualGuests: guests,
      status: "completed",
      prepared,
      consumed,
      note: `Buffet dinner · ${guests} guests served (demo record #${seq})`,
    });
  }

  services.push({
    id: `svc-${today.replaceAll("-", "")}`,
    date: today,
    weekday: weekdayOfISO(today),
    serviceType: "Dinner",
    expectedGuests: 220,
    status: "upcoming",
    prepared: {},
    note: "Buffet dinner · 19:00 – 22:00 · tonight",
  });

  return services;
}

interface ExtraSeedInfo {
  record: SurplusRecord;
}

function buildSurplus(services: Service[]): ExtraSeedInfo[] {
  const items: ExtraSeedInfo[] = [];
  let n = 1000;

  for (const service of services) {
    if (service.status !== "completed" || !service.consumed) continue;

    for (const dish of dishes) {
      const prepared = service.prepared[dish.id] ?? 0;
      const consumed = service.consumed[dish.id] ?? 0;
      const qtyKg = Math.round((prepared - consumed) * dish.kgPerPortion * 10) / 10;
      if (qtyKg < 12) continue;

      n += 1;
      const record: SurplusRecord = {
        id: `sur-${n}`,
        serviceId: service.id,
        dishId: dish.id,
        dishName: dish.name,
        category: "prepared",
        qtyKg,
        preparedAt: service.weekday === "Friday" ? "21:45" : "21:30",
        storage:
          service.weekday === "Friday"
            ? "Chilled (≤5°C) within 40 min"
            : "Chilled (≤5°C) within 30 min",
        tempChecked: true,
        classification: {
          label: `${dish.name} — prepared food surplus`,
          confidence: 84 + (n % 9),
          simulated: true,
          note: "Demo vision simulation — staff confirmed dish and measured weight.",
        },
        confirmedBy: service.weekday === "Friday" ? "Noora Al Suwaidi" : "Chef Karim El-Sayed",
        createdAt: at(service.date, "22:35"),
        safety: {
          status: "verified",
          verifiedBy: "Chef Karim El-Sayed",
          verifiedAt: at(service.date, "22:50"),
          checks: [
            "Temperature log checked",
            "Storage conditions compliant",
            "Handling followed HACCP steps",
            "Quantity measured on site",
          ],
        },
        outcome: "internal_use",
      };

      items.push({ record });
    }
  }

  // The most recent surplus service is left awaiting human safety verification.
  const latestServiceId = items.reduce(
    (max, item) => (item.record.serviceId > max ? item.record.serviceId : max),
    "",
  );
  for (const item of items) {
    if (item.record.serviceId !== latestServiceId) continue;
    item.record.safety = { status: "pending" };
    item.record.tempChecked = false;
    item.record.outcome = undefined;
  }

  return items;
}

function requestEvents(base: RequestEvent[]): RequestEvent[] {
  return base;
}

function buildRequests(records: SurplusRecord[]): RedistributionRequest[] {
  const requests: RedistributionRequest[] = [];
  const verified = records
    .filter((record) => record.safety.status === "verified")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const dishPool = (dishId: string) => verified.filter((record) => record.dishId === dishId);

  const make = (
    code: string,
    record: SurplusRecord | undefined,
    partnerId: string,
    status: RedistributionRequest["status"],
    windowLabel: string,
    createdBy: string,
    events: RequestEvent[],
  ) => {
    if (!record) return;
    const dish = dishes.find((d) => d.id === record.dishId);
    if (!dish) return;

    requests.push({
      id: `req-${code.slice(2)}`,
      code,
      surplusRecordId: record.id,
      partnerId,
      dishName: record.dishName,
      dishCategory: dish.category,
      qtyKg: record.qtyKg,
      pickupLocation: "Loading dock B — Marina View Hotel, Dubai Marina",
      window: windowLabel,
      status,
      createdBy,
      createdAt: events[0].at,
      updatedAt: events[events.length - 1]?.at ?? events[0].at,
      events: requestEvents(events),
    });
    record.requestId = `req-${code.slice(2)}`;
    record.outcome = "requested";
  };

  const veg = dishPool("roasted-vegetables");
  const rice = dishPool("saffron-rice");

  const vegA = veg[veg.length - 1];
  if (vegA) {
    const d0 = vegA.createdAt.slice(0, 10);
    const d1 = addDays(d0, 1);
    make("R-2037", vegA, "p-albarsha", "completed", "19:30 – 21:00", "Amina Haddad", [
      { at: at(d0, "22:55"), actor: "manager", text: "Amina approved the surplus request after safety verification." },
      { at: at(d0, "22:56"), actor: "agent", text: "Request sent to Al Barsha Community Kitchen (demo partner)." },
      { at: at(d1, "08:05"), actor: "partner", text: "Accepted. Collection scheduled for 19:30 – 21:00." },
      { at: at(d1, "19:42"), actor: "partner", text: "Collection confirmed — chilled crate, temperature log checked." },
      { at: at(d1, "20:10"), actor: "partner", text: "Marked as completed. Received at the community kitchen." },
    ]);
  }

  const riceA = rice[0];
  if (riceA) {
    const d0 = riceA.createdAt.slice(0, 10);
    const d1 = addDays(d0, 1);
    make("R-2038", riceA, "p-harbour", "declined", "20:00 – 21:30", "Amina Haddad", [
      { at: at(d0, "23:05"), actor: "manager", text: "Amina approved the surplus request after safety verification." },
      { at: at(d1, "07:40"), actor: "partner", text: "Declined — no refrigerated vehicle available for this window." },
    ]);
  }

  const vegB = veg[veg.length - 2];
  if (vegB) {
    const d0 = vegB.createdAt.slice(0, 10);
    const d1 = addDays(d0, 1);
    make("R-2039", vegB, "p-harbour", "completed", "09:00 – 10:30", "Amina Haddad", [
      { at: at(d0, "23:00"), actor: "manager", text: "Amina approved the surplus request after safety verification." },
      { at: at(d1, "07:50"), actor: "partner", text: "Accepted. Collection scheduled for 09:00 – 10:30 the next morning." },
      { at: at(d1, "09:35"), actor: "partner", text: "Collected from loading dock B." },
      { at: at(d1, "09:40"), actor: "partner", text: "Marked as completed." },
    ]);
  }

  return requests;
}

export function buildSeedDB(): DB {
  const rng = mulberry32(20261204);
  const today = todayISO();
  const services = buildServices(rng);
  const surplusItems = buildSurplus(services);
  const records = surplusItems.map((item) => item.record);
  const requests = buildRequests(records);

  // Assign a few non-redistributed outcomes so Waste Memory has history.
  const leftovers = (dishId: string) =>
    records.filter((record) => record.dishId === dishId && record.outcome !== "requested");
  const composted = leftovers("saffron-rice");
  if (composted.length > 0) composted[composted.length - 1].outcome = "composted";
  const internalVeg = leftovers("roasted-vegetables");
  if (internalVeg.length > 0) internalVeg[internalVeg.length - 1].outcome = "internal_use";
  const internalRice = leftovers("saffron-rice");
  if (internalRice.length > 1) internalRice[1].outcome = "internal_use";

  const completed = services.filter((service) => service.status === "completed");
  const latestService = completed[completed.length - 1];
  const completedCollection = requests.find((request) => request.status === "completed");
  const pendingRecord = records.find((record) => record.safety.status === "pending");
  const latestRice = records
    .filter((record) => record.dishId === "saffron-rice")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const now = new Date().toISOString();

  const activity: Activity[] = [
    ...(completedCollection
      ? [
          {
            id: "act-1",
            at: completedCollection.updatedAt,
            kind: "partner" as const,
            text: `A partner collected ${completedCollection.qtyKg.toFixed(1)} kg of ${completedCollection.dishName.toLowerCase()} (${completedCollection.code}).`,
          },
        ]
      : []),
    {
      id: "act-2",
      at: at(addDays(latestService.date, -1), "09:42"),
      kind: "learning",
      text: "Outcome logged. FoodWise keeps weekday surplus history to sharpen the next forecast.",
    },
    ...(latestRice
      ? [
          {
            id: "act-3",
            at: latestRice.createdAt,
            kind: "surplus" as const,
            text: `Recorded ${latestRice.qtyKg.toFixed(1)} kg ${latestRice.dishName.toLowerCase()} surplus after dinner.`,
          },
        ]
      : []),
    {
      id: "act-4",
      at: at(addDays(latestService.date, -2), "10:10"),
      kind: "agent",
      text: "Waste Memory: saffron rice keeps generating surplus on Friday services.",
    },
    ...(pendingRecord
      ? [
          {
            id: "act-5",
            at: pendingRecord.createdAt,
            kind: "surplus" as const,
            text: `Recorded ${pendingRecord.qtyKg.toFixed(1)} kg ${pendingRecord.dishName.toLowerCase()} surplus. Safety verification is still pending.`,
          },
        ]
      : []),
    {
      id: "act-6",
      at: at(today, "08:55"),
      kind: "agent",
      text: "Daily briefing ready. Review the menu plan and approve changes before service.",
    },
  ];

  const decisions: PrepDecision[] = [];

  return {
    meta: {
      seededAt: now,
      sessionStartedAt: now,
      version: 1,
    },
    business: {
      name: "Marina View Hotel",
      group: "Marina View Hospitality (fictional)",
      location: "Dubai Marina, Dubai",
      manager: "Amina Haddad",
      chef: "Karim El-Sayed",
      staff: ["Amina Haddad", "Chef Karim El-Sayed", "Noora Al Suwaidi", "Ravi Menon"],
      currency: "AED",
    },
    dishes,
    ingredients,
    services,
    todayServiceId: `svc-${today.replaceAll("-", "")}`,
    decisions,
    surplusRecords: records,
    partners: [
      {
        id: "p-harbour",
        name: "Harbour Lights Food Rescue",
        area: "Dubai Marina / JLT",
        accepts: ["Main", "Side"],
        note: "Demo partner — refrigerated collection until 21:30.",
        demo: true,
      },
      {
        id: "p-albarsha",
        name: "Al Barsha Community Kitchen",
        area: "Al Barsha",
        accepts: ["Main", "Side", "Starter"],
        note: "Demo partner — community meal programme.",
        demo: true,
      },
      {
        id: "p-desert",
        name: "Desert Harvest Collective",
        area: "Al Quoz",
        accepts: ["Side", "Starter"],
        note: "Demo partner — morning collections only.",
        demo: true,
      },
    ],
    requests,
    activity,
  };
}
