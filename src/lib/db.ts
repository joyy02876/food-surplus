import { PrismaClient } from "@prisma/client";

// Reuse a single Prisma client across hot reloads in development to avoid
// exhausting database connections.
const globalForPrisma = globalThis as unknown as { foodwisePrisma?: PrismaClient };

export const prisma =
  globalForPrisma.foodwisePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.foodwisePrisma = prisma;
