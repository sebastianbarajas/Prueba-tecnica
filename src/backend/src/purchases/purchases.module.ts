import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PosPurchasesController } from './pos-purchases.controller';
import { PurchaseLookupController } from './purchase-lookup.controller';
import { PurchaseSweeper } from './purchase-sweeper';
import { PurchasesService } from './purchases.service';
import { WebPurchasesController } from './web-purchases.controller';

@Module({
  imports: [PrismaModule],
  controllers: [
    WebPurchasesController,
    PosPurchasesController,
    PurchaseLookupController,
  ],
  providers: [PurchasesService, PurchaseSweeper],
})
export class PurchasesModule {}
