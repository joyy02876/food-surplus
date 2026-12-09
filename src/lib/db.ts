import { PrismaClient } from "@prisma/client";

// Reuse a single PrismaClient across hot reloads / serverless invocations so we
// do not exhaust the SQLite connection.
const globalForPrisma = globalThis as unknown as { foodwisePrisma?: PrismaClient };

export const prisma =
  globalForPrisma.foodwisePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.foodwisePrisma = prisma;
