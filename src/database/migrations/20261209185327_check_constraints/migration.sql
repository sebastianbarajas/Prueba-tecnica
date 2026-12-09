-- Hand-edited CHECK constraints (plan §3). Prisma does not declare them.

ALTER TABLE "Trip" ADD CONSTRAINT "Trip_originId_destinationId_check" CHECK ("originId" <> "destinationId");

ALTER TABLE "Trip" ADD CONSTRAINT "Trip_maxTicketsPerPurchase_check" CHECK ("maxTicketsPerPurchase" > 0);

ALTER TABLE "TicketType" ADD CONSTRAINT "TicketType_priceCents_check" CHECK ("priceCents" > 0);

ALTER TABLE "TicketType" ADD CONSTRAINT "TicketType_capacity_check" CHECK ("capacity" > 0);

ALTER TABLE "TicketType" ADD CONSTRAINT "TicketType_available_non_negative_check" CHECK ("available" >= 0);

ALTER TABLE "TicketType" ADD CONSTRAINT "TicketType_available_capacity_check" CHECK ("available" <= "capacity");

ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_quantity_check" CHECK ("quantity" > 0);
