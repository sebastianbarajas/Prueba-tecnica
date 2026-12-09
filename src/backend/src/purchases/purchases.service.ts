import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { formatDepartureAt } from '../catalog/catalog.service';
import { DomainError } from '../common/domain-error';
import type { FieldError } from '../common/validation-pipe';
import {
  PAYMENT_GATEWAY,
  type PaymentCharge,
  type PaymentChargeResult,
  type PaymentGateway,
} from '../payments/payment-gateway';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePurchaseDto } from './create-purchase.dto';
import { FOLIO_ALPHABET, generateFolio, normalizeFolio } from './folio';
import { maskEmail } from './mask-email';
import { paymentTimeoutMs } from './payment-timeout';
import { calculatePurchaseTotalCents } from './purchase-total';
import { hashPurchaseRequest } from './request-hash';

export type PurchaseChannel = 'WEB' | 'POS';

export interface PurchaseTicketResponse {
  id: string;
  ticketType: string;
  passengerName: string;
}

export interface PurchaseResponse {
  folio: string;
  status: 'CONFIRMED' | 'REJECTED';
  channel: PurchaseChannel;
  trip: {
    id: string;
    origin: string;
    destination: string;
    originTimezone: string;
    departureAt: string;
  };
  contact: {
    name: string;
    email: string;
  };
  items: {
    ticketTypeId: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
  }[];
  totalCents: number;
  tickets?: PurchaseTicketResponse[];
  createdAt: string;
}

interface ReservedLine {
  ticketTypeId: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  passengerNames: string[];
}

interface ReservedPurchase {
  id: string;
  folio: string;
  createdAt: Date;
}

const FOLIO_INSERT_ATTEMPTS = 3;
const FOLIO_PATTERN = new RegExp(`^[${FOLIO_ALPHABET}]{8}$`);

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_GATEWAY) private readonly payments: PaymentGateway,
  ) {}

  async create(
    channel: PurchaseChannel,
    idempotencyKey: string,
    request: CreatePurchaseDto,
  ): Promise<PurchaseResponse> {
    const requestHash = hashPurchaseRequest({
      tripId: request.tripId,
      contactName: request.contact.name,
      contactEmail: request.contact.email,
      items: request.items,
      paymentToken: request.payment.token,
    });
    const replay = await this.replayStoredPurchase(
      channel,
      idempotencyKey,
      requestHash,
      request,
    );
    if (replay) {
      return replay;
    }

    const trip = await this.prisma.trip.findUnique({
      where: { id: request.tripId },
      select: {
        id: true,
        departureAt: true,
        maxTicketsPerPurchase: true,
        origin: { select: { name: true, timezone: true } },
        destination: { select: { name: true } },
        ticketTypes: {
          select: { id: true, name: true, priceCents: true },
        },
      },
    });
    if (!trip) {
      throw new DomainError('TRIP_NOT_FOUND');
    }
    if (trip.departureAt.getTime() <= Date.now()) {
      throw new DomainError('TRIP_DEPARTED');
    }

    const ticketTypes = new Map(
      trip.ticketTypes.map((type) => [type.id, type]),
    );
    const details = purchaseValidationErrors(
      request.items,
      ticketTypes,
      trip.maxTicketsPerPurchase,
    );
    if (details.length > 0) {
      throw new DomainError('VALIDATION_ERROR', details);
    }

    const lines = request.items
      .filter((item) => item.quantity > 0)
      .map((item) => {
        const ticketType = ticketTypes.get(item.ticketTypeId);
        if (!ticketType) {
          throw new DomainError('VALIDATION_ERROR', [
            { field: 'items', message: 'no pertenece al viaje' },
          ]);
        }
        return {
          ticketTypeId: ticketType.id,
          name: ticketType.name,
          quantity: item.quantity,
          unitPriceCents: ticketType.priceCents,
          passengerNames: item.passengerNames,
        };
      });
    const totalCents = calculatePurchaseTotalCents(lines);

    let purchase: ReservedPurchase;
    try {
      purchase = await this.reservePurchase({
        tripId: trip.id,
        channel,
        idempotencyKey,
        requestHash,
        contactName: request.contact.name,
        contactEmail: request.contact.email,
        totalCents,
        lines,
      });
    } catch (error) {
      if (!isIdempotencyKeyCollision(error)) {
        throw error;
      }
      const resolved = await this.replayStoredPurchase(
        channel,
        idempotencyKey,
        requestHash,
        request,
      );
      if (!resolved) {
        throw error;
      }
      return resolved;
    }
    const folio = purchase.folio;

    const outcome = await this.chargeOutcome({
      amountCents: totalCents,
      currency: 'MXN',
      reference: folio,
      idempotencyKey,
      paymentToken: request.payment.token,
    });

    if (outcome === 'APPROVED') {
      const tickets = await this.confirmPurchase(purchase.id, lines);
      return purchaseResponse({
        folio,
        status: 'CONFIRMED',
        channel,
        trip,
        contact: request.contact,
        lines,
        totalCents,
        createdAt: purchase.createdAt,
        tickets,
      });
    }

    await this.rejectPurchase(purchase.id, lines);
    return purchaseResponse({
      folio,
      status: 'REJECTED',
      channel,
      trip,
      contact: request.contact,
      lines,
      totalCents,
      createdAt: purchase.createdAt,
    });
  }

  async findByFolio(rawFolio: string): Promise<PurchaseResponse> {
    const folio = normalizeFolio(rawFolio);
    if (!FOLIO_PATTERN.test(folio)) {
      throw new DomainError('PURCHASE_NOT_FOUND');
    }

    const purchase = await this.prisma.purchase.findUnique({
      where: { folio },
      include: {
        trip: {
          select: {
            id: true,
            departureAt: true,
            origin: { select: { name: true, timezone: true } },
            destination: { select: { name: true } },
          },
        },
        items: {
          include: { ticketType: { select: { name: true } } },
        },
        tickets: {
          include: { ticketType: { select: { name: true } } },
        },
      },
    });
    if (!purchase || purchase.status === 'PENDING') {
      throw new DomainError('PURCHASE_NOT_FOUND');
    }

    return purchaseResponse({
      folio: purchase.folio.trim(),
      status: purchase.status,
      channel: purchase.channel,
      trip: purchase.trip,
      contact: {
        name: purchase.contactName,
        email: purchase.contactEmail,
      },
      lines: lookupLines(purchase.items),
      totalCents: purchase.totalCents,
      createdAt: purchase.createdAt,
      tickets:
        purchase.status === 'CONFIRMED'
          ? lookupTickets(purchase.tickets)
          : undefined,
    });
  }

  private async replayStoredPurchase(
    channel: PurchaseChannel,
    idempotencyKey: string,
    requestHash: string,
    request: CreatePurchaseDto,
  ): Promise<PurchaseResponse | undefined> {
    const existing = await this.prisma.purchase.findUnique({
      where: {
        channel_idempotencyKey: { channel, idempotencyKey },
      },
      include: {
        trip: {
          select: {
            id: true,
            departureAt: true,
            origin: { select: { name: true, timezone: true } },
            destination: { select: { name: true } },
          },
        },
        items: {
          include: { ticketType: { select: { name: true } } },
        },
        tickets: {
          include: { ticketType: { select: { name: true } } },
        },
      },
    });
    if (!existing) {
      return undefined;
    }
    if (existing.status === 'PENDING') {
      throw new DomainError('IDEMPOTENCY_IN_PROGRESS');
    }
    if (existing.requestHash !== requestHash) {
      throw new DomainError('IDEMPOTENCY_KEY_REUSED');
    }

    const lines = storedLines(existing.items, request);
    return purchaseResponse({
      folio: existing.folio.trim(),
      status: existing.status,
      channel: existing.channel,
      trip: existing.trip,
      contact: {
        name: existing.contactName,
        email: existing.contactEmail,
      },
      lines,
      totalCents: existing.totalCents,
      createdAt: existing.createdAt,
      tickets:
        existing.status === 'CONFIRMED'
          ? storedTickets(existing.tickets, lines)
          : undefined,
    });
  }

  private async reservePurchase(input: {
    tripId: string;
    channel: PurchaseChannel;
    idempotencyKey: string;
    requestHash: string;
    contactName: string;
    contactEmail: string;
    totalCents: number;
    lines: readonly ReservedLine[];
  }): Promise<ReservedPurchase> {
    for (let attempt = 1; attempt <= FOLIO_INSERT_ATTEMPTS; attempt += 1) {
      const folio = generateFolio();
      try {
        const purchase = await this.prisma.$transaction(async (tx) => {
          for (const line of inIdOrder(input.lines)) {
            const updated = await tx.ticketType.updateMany({
              where: {
                id: line.ticketTypeId,
                available: { gte: line.quantity },
              },
              data: { available: { decrement: line.quantity } },
            });
            if (updated.count !== 1) {
              throw new DomainError('INSUFFICIENT_CAPACITY');
            }
          }

          return tx.purchase.create({
            data: {
              folio,
              tripId: input.tripId,
              channel: input.channel,
              status: 'PENDING',
              idempotencyKey: input.idempotencyKey,
              requestHash: input.requestHash,
              contactName: input.contactName,
              contactEmail: input.contactEmail,
              totalCents: input.totalCents,
              items: {
                create: input.lines.map((line) => ({
                  ticketTypeId: line.ticketTypeId,
                  quantity: line.quantity,
                  unitPriceCents: line.unitPriceCents,
                })),
              },
            },
          });
        });
        return {
          id: purchase.id,
          folio,
          createdAt: purchase.createdAt,
        };
      } catch (error) {
        if (attempt < FOLIO_INSERT_ATTEMPTS && isFolioCollision(error)) {
          continue;
        }
        throw error;
      }
    }

    throw new Error('Folio attempts exhausted');
  }

  private async chargeOutcome(
    input: PaymentCharge,
  ): Promise<PaymentChargeResult | 'FAILED' | 'TIMEOUT'> {
    const chargePromise = this.payments.charge(input);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'TIMEOUT'>((resolve) => {
      timer = setTimeout(() => resolve('TIMEOUT'), paymentTimeoutMs());
    });

    try {
      return await Promise.race([
        chargePromise.then(
          (result) => result,
          () => 'FAILED' as const,
        ),
        timeout,
      ]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  private async confirmPurchase(
    purchaseId: string,
    lines: readonly ReservedLine[],
  ): Promise<PurchaseTicketResponse[]> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.purchase.updateMany({
        where: { id: purchaseId, status: 'PENDING' },
        data: { status: 'CONFIRMED' },
      });
      if (updated.count !== 1) {
        throw new Error('Purchase is no longer pending');
      }

      const created: PurchaseTicketResponse[] = [];
      for (const line of lines) {
        for (const passengerName of line.passengerNames) {
          const ticket = await tx.ticket.create({
            data: {
              purchaseId,
              ticketTypeId: line.ticketTypeId,
              passengerName,
            },
          });
          created.push({
            id: ticket.id,
            ticketType: line.name,
            passengerName,
          });
        }
      }
      return created;
    });
  }

  private async rejectPurchase(
    purchaseId: string,
    lines: readonly ReservedLine[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.purchase.updateMany({
        where: { id: purchaseId, status: 'PENDING' },
        data: { status: 'REJECTED' },
      });
      if (updated.count !== 1) {
        throw new Error('Purchase is no longer pending');
      }

      for (const line of inIdOrder(lines)) {
        await tx.ticketType.update({
          where: { id: line.ticketTypeId },
          data: { available: { increment: line.quantity } },
        });
      }
    });
  }
}

interface StoredLookupItem {
  ticketTypeId: string;
  quantity: number;
  unitPriceCents: number;
  ticketType: { name: string };
}

interface StoredLookupTicket {
  id: string;
  passengerName: string;
  ticketType: { name: string };
}

function lookupLines(items: readonly StoredLookupItem[]): ReservedLine[] {
  return [...items]
    .sort(
      (left, right) =>
        compareId(left.ticketType.name, right.ticketType.name) ||
        compareId(left.ticketTypeId, right.ticketTypeId),
    )
    .map((item) => ({
      ticketTypeId: item.ticketTypeId,
      name: item.ticketType.name,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      passengerNames: [],
    }));
}

function lookupTickets(
  tickets: readonly StoredLookupTicket[],
): PurchaseTicketResponse[] {
  return [...tickets]
    .sort(
      (left, right) =>
        compareId(left.ticketType.name, right.ticketType.name) ||
        compareId(left.passengerName, right.passengerName) ||
        compareId(left.id, right.id),
    )
    .map((ticket) => ({
      id: ticket.id,
      ticketType: ticket.ticketType.name,
      passengerName: ticket.passengerName,
    }));
}

function purchaseResponse(input: {
  folio: string;
  status: PurchaseResponse['status'];
  channel: PurchaseChannel;
  trip: {
    id: string;
    departureAt: Date;
    origin: { name: string; timezone: string };
    destination: { name: string };
  };
  contact: { name: string; email: string };
  lines: readonly ReservedLine[];
  totalCents: number;
  createdAt: Date;
  tickets?: PurchaseTicketResponse[];
}): PurchaseResponse {
  const response: PurchaseResponse = {
    folio: input.folio,
    status: input.status,
    channel: input.channel,
    trip: {
      id: input.trip.id,
      origin: input.trip.origin.name,
      destination: input.trip.destination.name,
      originTimezone: input.trip.origin.timezone,
      departureAt: formatDepartureAt(
        input.trip.departureAt,
        input.trip.origin.timezone,
      ),
    },
    contact: {
      name: input.contact.name,
      email: maskEmail(input.contact.email),
    },
    items: input.lines.map((line) => ({
      ticketTypeId: line.ticketTypeId,
      name: line.name,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
    })),
    totalCents: input.totalCents,
    createdAt: input.createdAt.toISOString(),
  };
  if (input.tickets !== undefined) {
    response.tickets = input.tickets;
  }
  return response;
}

function purchaseValidationErrors(
  items: CreatePurchaseDto['items'],
  ticketTypes: ReadonlyMap<string, { id: string }>,
  maxTicketsPerPurchase: number,
): FieldError[] {
  const details: FieldError[] = [];
  items.forEach((item, index) => {
    if (!ticketTypes.has(item.ticketTypeId)) {
      details.push({
        field: `items.${index}.ticketTypeId`,
        message: 'no pertenece al viaje',
      });
    }
  });

  const requestedTickets = items.reduce(
    (total, item) => total + item.quantity,
    0,
  );
  if (requestedTickets > maxTicketsPerPurchase) {
    details.push({
      field: 'items',
      message: 'excede el máximo por compra',
    });
  }
  return details;
}

function storedLines(
  items: readonly {
    ticketTypeId: string;
    quantity: number;
    unitPriceCents: number;
    ticketType: { name: string };
  }[],
  request: CreatePurchaseDto,
): ReservedLine[] {
  const byType = new Map(items.map((item) => [item.ticketTypeId, item]));
  return request.items
    .filter((item) => item.quantity > 0)
    .map((item) => {
      const stored = byType.get(item.ticketTypeId);
      if (!stored) {
        throw new Error('Stored purchase is missing an item');
      }
      return {
        ticketTypeId: stored.ticketTypeId,
        name: stored.ticketType.name,
        quantity: stored.quantity,
        unitPriceCents: stored.unitPriceCents,
        passengerNames: item.passengerNames,
      };
    });
}

function storedTickets(
  tickets: readonly {
    id: string;
    ticketTypeId: string;
    passengerName: string;
    ticketType: { name: string };
  }[],
  lines: readonly ReservedLine[],
): PurchaseTicketResponse[] {
  const remaining = tickets.map((ticket) => ({
    id: ticket.id,
    ticketTypeId: ticket.ticketTypeId,
    ticketType: ticket.ticketType.name,
    passengerName: ticket.passengerName,
  }));
  const created: PurchaseTicketResponse[] = [];
  for (const line of lines) {
    for (const passengerName of line.passengerNames) {
      const index = remaining.findIndex(
        (ticket) =>
          ticket.ticketTypeId === line.ticketTypeId &&
          ticket.passengerName === passengerName,
      );
      const ticket = index < 0 ? undefined : remaining[index];
      if (!ticket) {
        throw new Error('Stored purchase is missing a ticket');
      }
      remaining.splice(index, 1);
      created.push({
        id: ticket.id,
        ticketType: ticket.ticketType,
        passengerName: ticket.passengerName,
      });
    }
  }
  return created;
}

function inIdOrder(lines: readonly ReservedLine[]): ReservedLine[] {
  return [...lines].sort((left, right) =>
    compareId(left.ticketTypeId, right.ticketTypeId),
  );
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

function isFolioCollision(error: unknown): boolean {
  const known = knownUniqueViolation(error);
  if (!known) {
    return false;
  }
  return mentionsFolio(known.meta?.target);
}

function isIdempotencyKeyCollision(error: unknown): boolean {
  const known = knownUniqueViolation(error);
  if (!known || mentionsFolio(known.meta?.target)) {
    return false;
  }
  return (
    mentionsIdempotencyKey(known.meta?.target) ||
    mentionsIdempotencyKey(known.message)
  );
}

function knownUniqueViolation(
  error: unknown,
): Prisma.PrismaClientKnownRequestError | undefined {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  ) {
    return error;
  }
  return undefined;
}

function mentionsFolio(target: unknown): boolean {
  return mentionsConstraintField(target, 'folio');
}

function mentionsIdempotencyKey(target: unknown): boolean {
  return mentionsConstraintField(target, 'idempotencyKey');
}

function mentionsConstraintField(target: unknown, fieldName: string): boolean {
  if (typeof target === 'string') {
    return target.includes(fieldName);
  }
  if (!Array.isArray(target)) {
    return false;
  }
  return target.some(
    (field) => typeof field === 'string' && field.includes(fieldName),
  );
}
