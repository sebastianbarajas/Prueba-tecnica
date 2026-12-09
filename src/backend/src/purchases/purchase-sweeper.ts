import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { paymentTimeoutMs, PURCHASE_SWEEP_MARGIN_MS } from './payment-timeout';

@Injectable()
export class PurchaseSweeper implements OnApplicationBootstrap {
  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.sweepAbandonedPurchases();
  }

  private async sweepAbandonedPurchases(): Promise<void> {
    const cutoff = new Date(
      Date.now() - paymentTimeoutMs() - PURCHASE_SWEEP_MARGIN_MS,
    );

    await this.prisma.$transaction(async (tx) => {
      const abandoned = await tx.purchase.findMany({
        where: {
          status: 'PENDING',
          createdAt: { lt: cutoff },
        },
        include: { items: true },
      });

      const items = abandoned
        .flatMap((purchase) => purchase.items)
        .sort((left, right) =>
          compareId(left.ticketTypeId, right.ticketTypeId),
        );

      for (const item of items) {
        await tx.ticketType.update({
          where: { id: item.ticketTypeId },
          data: { available: { increment: item.quantity } },
        });
      }

      for (const purchase of abandoned) {
        await tx.ticket.deleteMany({ where: { purchaseId: purchase.id } });
        await tx.purchaseItem.deleteMany({
          where: { purchaseId: purchase.id },
        });
        const removed = await tx.purchase.deleteMany({
          where: { id: purchase.id, status: 'PENDING' },
        });
        if (removed.count !== 1) {
          throw new Error('Purchase is no longer pending');
        }
      }
    });
  }
}

function compareId(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}
