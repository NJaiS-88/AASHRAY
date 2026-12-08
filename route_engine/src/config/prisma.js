import "dotenv/config";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({
    adapter,
});

let prismaCircuitUntil = 0;

export function isPrismaCircuitOpen() {
    return Date.now() < prismaCircuitUntil;
}

export function tripPrismaCircuit(cooldownMs = 5 * 60 * 1000) {
    prismaCircuitUntil = Date.now() + cooldownMs;
}

export default prisma;
