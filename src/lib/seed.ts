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

const TODAY = "2026-12-04";
const WEEKDAYS: Weekday[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function weekdayOf(date: string): Weekday {
  return WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
}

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

const HISTORY: Array<[string, number]> = [
  ["2026-11-12", 214],
  ["2026-11-13", 239],
  ["2026-11-14", 248],
  ["2026-11-18", 203],
  ["2026-11-19", 221],
  ["2026-11-20", 243],
  ["2026-11-21", 251],
  ["2026-11-25", 198],
  ["2026-11-26", 218],
  ["2026-11-27", 240],
  ["2026-11-28", 247],
  ["2026-12-02", 206],
  ["2026-12-03", 223],
];

function buildServices(rng: () => number): Service[] {
  const services: Service[] = [];
  let seq = 0;

  for (const [date, guests] of HISTORY) {
    seq += 1;
    const weekday = weekdayOf(date);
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
    id: `svc-${TODAY.replaceAll("-", "")}`,
    date: TODAY,
    weekday: weekdayOf(TODAY),
    serviceType: "Dinner",
    expectedGuests: 220,
    status: "upcoming",
    prepared: {},
    note: "Buffet dinner · 19:00–22:00 · tonight",
  });

  return services;
}

interface ExtraSeedInfo {
  record: SurplusRecord;
  key: string;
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
      const isPending = service.date === "2026-12-03";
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
        tempChecked: !isPending,
        classification: {
          label: `${dish.name} — prepared food surplus`,
          confidence: 84 + (n % 9),
          simulated: true,
          note: "Demo vision simulation — staff confirmed dish and measured weight.",
        },
        confirmedBy: service.weekday === "Friday" ? "Noora Al Suwaidi" : "Chef Karim El-Sayed",
        createdAt: `${service.date}T22:35:00.000Z`,
        safety: isPending
          ? { status: "pending" }
          : {
              status: "verified",
              verifiedBy: "Chef Karim El-Sayed",
              verifiedAt: `${service.date}T22:50:00.000Z`,
              checks: [
                "Temperature log checked",
                "Storage conditions compliant",
                "Handling followed HACCP steps",
                "Quantity measured on site",
              ],
            },
        outcome: isPending ? undefined : "internal_use",
      };

      items.push({ record, key: `${service.date}|${dish.id}` });
    }
  }

  return items;
}

function requestEvents(base: RequestEvent[]): RequestEvent[] {
  return base;
}

function buildRequests(records: ExtraSeedInfo[]): RedistributionRequest[] {
  const requests: RedistributionRequest[] = [];
  const byKey = new Map(records.map((item) => [item.key, item.record]));

  const make = (
    code: string,
    key: string,
    partnerId: string,
    status: RedistributionRequest["status"],
    windowLabel: string,
    createdBy: string,
    createdAt: string,
    events: RequestEvent[],
  ) => {
    const record = byKey.get(key);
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
      createdAt,
      updatedAt: events[events.length - 1]?.at ?? createdAt,
      events: requestEvents(events),
    });
    record.requestId = `req-${code.slice(2)}`;
    record.outcome = "requested";
  };

  make(
    "R-2037",
    "2026-11-19|roasted-vegetables",
    "p-albarsha",
    "completed",
    "19:30 – 21:00",
    "Amina Haddad",
    "2026-11-19T22:55:00.000Z",
    [
      {
        at: "2026-11-19T22:55:00.000Z",
        actor: "manager",
        text: "Amina approved the surplus request after safety verification.",
      },
      {
        at: "2026-11-19T22:56:00.000Z",
        actor: "agent",
        text: "Request sent to Al Barsha Community Kitchen (demo partner).",
      },
      {
        at: "2026-11-20T08:05:00.000Z",
        actor: "partner",
        text: "Accepted. Collection scheduled for 19:30 – 21:00.",
      },
      {
        at: "2026-11-20T19:42:00.000Z",
        actor: "partner",
        text: "Collection confirmed — chilled crate, temperature log checked.",
      },
      {
        at: "2026-11-20T20:10:00.000Z",
        actor: "partner",
        text: "Marked as completed. Received at the community kitchen.",
      },
    ],
  );

  make(
    "R-2038",
    "2026-11-20|saffron-rice",
    "p-harbour",
    "declined",
    "20:00 – 21:30",
    "Amina Haddad",
    "2026-11-20T23:05:00.000Z",
    [
      {
        at: "2026-11-20T23:05:00.000Z",
        actor: "manager",
        text: "Amina approved the surplus request after safety verification.",
      },
      {
        at: "2026-11-21T07:40:00.000Z",
        actor: "partner",
        text: "Declined — no refrigerated vehicle available for this window.",
      },
    ],
  );

  make(
    "R-2039",
    "2026-11-26|roasted-vegetables",
    "p-harbour",
    "completed",
    "09:00 – 10:30",
    "Amina Haddad",
    "2026-11-26T23:00:00.000Z",
    [
      {
        at: "2026-11-26T23:00:00.000Z",
        actor: "manager",
        text: "Amina approved the surplus request after safety verification.",
      },
      {
        at: "2026-11-27T07:50:00.000Z",
        actor: "partner",
        text: "Accepted. Collection scheduled for 09:00 – 10:30 the next morning.",
      },
      {
        at: "2026-11-27T09:35:00.000Z",
        actor: "partner",
        text: "Collected from loading dock B.",
      },
      {
        at: "2026-11-27T09:40:00.000Z",
        actor: "partner",
        text: "Marked as completed.",
      },
    ],
  );

  return requests;
}

export function buildSeedDB(): DB {
  const rng = mulberry32(20261204);
  const services = buildServices(rng);
  const surplusItems = buildSurplus(services);
  const requests = buildRequests(surplusItems);
  const records = surplusItems.map((item) => item.record);

  const veg103 = records.find((r) => r.serviceId === "svc-20261203");
  const rice1127 = records.find((r) => r.serviceId === "svc-20261127");
  const veg1126 = records.find((r) => r.serviceId === "svc-20261126");

  for (const record of records) {
    if (record.safety.status === "pending") continue;
    if (record.dishId === "saffron-rice" && record.serviceId === "svc-20261113") {
      record.outcome = "composted";
    }
    if (record.dishId === "roasted-vegetables" && record.serviceId === "svc-20261112") {
      record.outcome = "internal_use";
    }
    if (record.dishId === "saffron-rice" && record.serviceId === "svc-20261127") {
      record.outcome = "internal_use";
    }
  }

  const now = new Date().toISOString();

  const activity: Activity[] = [
    {
      id: "act-1",
      at: "2026-11-27T09:40:00.000Z",
      kind: "partner",
      text: `Harbour Lights collected ${veg1126?.qtyKg.toFixed(1) ?? "35.9"} kg of roasted vegetables (R-2039).`,
    },
    {
      id: "act-2",
      at: "2026-11-27T09:42:00.000Z",
      kind: "learning",
      text: "Outcome logged. FoodWise keeps Thursday vegetable surplus in the learning history.",
    },
    {
      id: "act-3",
      at: "2026-11-27T22:40:00.000Z",
      kind: "surplus",
      text: `Recorded ${rice1127?.qtyKg.toFixed(1) ?? "46.6"} kg saffron rice surplus after Friday dinner.`,
    },
    {
      id: "act-4",
      at: "2026-11-28T10:10:00.000Z",
      kind: "agent",
      text: "Waste Memory: saffron rice has generated surplus on 3 consecutive Friday services.",
    },
    {
      id: "act-5",
      at: "2026-12-03T22:40:00.000Z",
      kind: "surplus",
      text: `Recorded ${veg103?.qtyKg.toFixed(1) ?? "36.4"} kg roasted vegetable surplus. Safety verification is still pending.`,
    },
    {
      id: "act-6",
      at: "2026-12-04T08:55:00.000Z",
      kind: "agent",
      text: "Daily briefing ready: 220 guests tonight. Friday rice pattern is due to repeat.",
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
    todayServiceId: `svc-${TODAY.replaceAll("-", "")}`,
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
