import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

beforeAll(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "Ticket", "PurchaseItem", "Purchase", "TicketType", "Trip", "Location" RESTART IDENTITY CASCADE',
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});
