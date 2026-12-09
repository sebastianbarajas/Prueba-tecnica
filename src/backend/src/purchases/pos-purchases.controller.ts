import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CreatePurchaseDto } from './create-purchase.dto';
import { IdempotencyKey, idempotencyKeyPipe } from './idempotency-key.pipe';
import { PurchaseResponse, PurchasesService } from './purchases.service';

@Controller()
export class PosPurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Post('pos/purchases')
  @HttpCode(HttpStatus.CREATED)
  create(
    @IdempotencyKey(idempotencyKeyPipe) idempotencyKey: string,
    @Body() body: CreatePurchaseDto,
  ): Promise<PurchaseResponse> {
    return this.purchases.create('POS', idempotencyKey, body);
  }
}
