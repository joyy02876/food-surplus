// Roles and their capabilities. Kept in one place so the data model, the seed,
// navigation visibility and API guards all agree on the same vocabulary.
export const ROLES = [
  "admin",
  "f_and_b_manager",
  "chef",
  "kitchen_manager",
  "procurement",
] as const;

export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrator",
  f_and_b_manager: "F&B Manager",
  chef: "Executive Chef",
  kitchen_manager: "Kitchen Manager",
  procurement: "Procurement Officer",
};

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}
