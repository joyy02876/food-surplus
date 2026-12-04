export type Weekday =
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday"
  | "Sunday";

export type ServiceType = "Dinner";
export type DishCategory = "Main" | "Side" | "Starter";
export type FoodCategory = "untouched" | "prepared" | "plate";
export type SafetyStatus = "pending" | "verified" | "rejected";

export type RequestStatus =
  | "awaiting_approval"
  | "awaiting_partner"
  | "collection_scheduled"
  | "collected"
  | "completed"
  | "declined"
  | "cancelled";

export interface Ingredient {
  id: string;
  name: string;
  unit: "kg" | "L";
  unitCost: number;
  stock: number;
}

export interface RecipeLine {
  ingredientId: string;
  qty: number;
}

export interface Dish {
  id: string;
  name: string;
  category: DishCategory;
  costPerPortion: number;
  kgPerPortion: number;
  recipe: RecipeLine[];
  habitByWeekday: Record<Weekday, number>;
}

export interface Service {
  id: string;
  date: string;
  weekday: Weekday;
  serviceType: ServiceType;
  expectedGuests: number;
  actualGuests?: number;
  status: "completed" | "upcoming";
  prepared: Record<string, number>;
  consumed?: Record<string, number>;
  note?: string;
}

export interface PrepDecision {
  id: string;
  serviceId: string;
  dishId: string;
  action: "approved" | "rejected";
  portions?: number;
  previousPortions: number;
  recommendedPortions: number;
  actor: string;
  at: string;
  note?: string;
}

export interface Classification {
  label: string;
  confidence: number;
  simulated: boolean;
  note: string;
}

export interface SurplusSafety {
  status: SafetyStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  checks?: string[];
  note?: string;
}

export interface SurplusRecord {
  id: string;
  serviceId: string;
  dishId: string;
  dishName: string;
  category: FoodCategory;
  qtyKg: number;
  preparedAt: string;
  storage: string;
  tempChecked: boolean;
  classification: Classification;
  confirmedBy: string;
  createdAt: string;
  safety: SurplusSafety;
  outcome?: "internal_use" | "requested" | "composted";
  requestId?: string;
}

export interface Partner {
  id: string;
  name: string;
  area: string;
  accepts: DishCategory[];
  note: string;
  demo: true;
}

export interface RequestEvent {
  at: string;
  actor: "manager" | "partner" | "staff" | "agent";
  text: string;
}

export interface RedistributionRequest {
  id: string;
  code: string;
  surplusRecordId: string;
  partnerId: string;
  dishName: string;
  dishCategory: DishCategory;
  qtyKg: number;
  pickupLocation: string;
  window: string;
  status: RequestStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  note?: string;
  events: RequestEvent[];
}

export interface Activity {
  id: string;
  at: string;
  kind: "agent" | "approval" | "surplus" | "safety" | "request" | "partner" | "learning";
  text: string;
}

export interface Business {
  name: string;
  group: string;
  location: string;
  manager: string;
  chef: string;
  staff: string[];
  currency: "AED";
}

export interface DB {
  meta: {
    seededAt: string;
    sessionStartedAt: string;
    version: number;
  };
  business: Business;
  dishes: Dish[];
  ingredients: Ingredient[];
  services: Service[];
  todayServiceId: string;
  decisions: PrepDecision[];
  surplusRecords: SurplusRecord[];
  partners: Partner[];
  requests: RedistributionRequest[];
  activity: Activity[];
}
