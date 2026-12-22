import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// The units of the mall as built in the game. A* is floor 1, B* is floor 2; A4
// is the cargo bay and A6 the game owner's own store, so neither is listed.
const INITIAL_STORES: Array<{ code: string; floor: number }> = [
  { code: "A1", floor: 1 },
  { code: "A2", floor: 1 },
  { code: "A3", floor: 1 },
  { code: "A5", floor: 1 },
  { code: "B1", floor: 2 },
  { code: "B2", floor: 2 },
  { code: "B3", floor: 2 },
  { code: "B4", floor: 2 },
  { code: "B5", floor: 2 },
  { code: "B6", floor: 2 },
];

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    // This runs on every start. Only an empty mall is filled, so a store a game
    // owner deleted does not come back with the next deploy.
    if (await prisma.store.count() > 0) {
      console.log("Seed skipped: the mall already has stores.");
      return;
    }
    const { count } = await prisma.store.createMany({
      data: INITIAL_STORES.map((store) => ({ ...store, displayName: `Store ${store.code}` })),
    });
    console.log(`Seed complete: ${count} stores created.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Seed failed", error);
  process.exit(1);
});
