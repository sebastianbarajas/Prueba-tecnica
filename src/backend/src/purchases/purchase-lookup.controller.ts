import { Controller, Get, Param } from '@nestjs/common';
import { PurchaseResponse, PurchasesService } from './purchases.service';

@Controller()
export class PurchaseLookupController {
  constructor(private readonly purchases: PurchasesService) {}

  @Get('purchases/:folio')
  findByFolio(@Param('folio') folio: string): Promise<PurchaseResponse> {
    return this.purchases.findByFolio(folio);
  }
}
