import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDefined,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Min,
  ValidateBy,
  ValidateNested,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import { normalizeEmail } from './normalize-email';
import { normalizeName } from './normalize-name';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function MaxNormalizedLength(
  max: number,
  name: string,
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return ValidateBy(
    {
      name,
      validator: {
        validate: (value: unknown): boolean =>
          typeof value !== 'string' || value.length <= max,
      },
    },
    {
      ...validationOptions,
      validateIf: (_object: object, value: unknown) => nonEmptyString(value),
    },
  );
}

function PassengerCountMatches(): PropertyDecorator {
  return ValidateBy({
    name: 'passengerCount',
    validator: {
      validate(value: unknown, args?: ValidationArguments): boolean {
        const quantity = isRecord(args?.object)
          ? args.object.quantity
          : undefined;
        if (!Array.isArray(value) || typeof quantity !== 'number') {
          return true;
        }
        if (!Number.isInteger(quantity)) {
          return true;
        }
        return value.length === quantity;
      },
    },
  });
}

function AtLeastOneTicket(): PropertyDecorator {
  return ValidateBy({
    name: 'atLeastOneTicket',
    validator: {
      validate(value: unknown): boolean {
        if (!Array.isArray(value) || value.length === 0) {
          return true;
        }
        let total = 0;
        for (const item of value) {
          if (!isRecord(item) || typeof item.quantity !== 'number') {
            return true;
          }
          if (!Number.isInteger(item.quantity) || item.quantity < 0) {
            return true;
          }
          total += item.quantity;
        }
        return total > 0;
      },
    },
  });
}

function UniqueTicketTypes(): PropertyDecorator {
  return ValidateBy({
    name: 'uniqueTicketType',
    validator: {
      validate(value: unknown): boolean {
        if (!Array.isArray(value)) {
          return true;
        }
        const ids: string[] = [];
        for (const item of value) {
          if (!isRecord(item) || typeof item.ticketTypeId !== 'string') {
            return true;
          }
          if (item.ticketTypeId.length === 0) {
            return true;
          }
          ids.push(item.ticketTypeId);
        }
        return new Set(ids).size === ids.length;
      },
    },
  });
}

export class ContactDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeName(value) : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxNormalizedLength(100, 'nameMaxLength')
  name!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsString()
  @IsNotEmpty()
  @IsEmail(
    {},
    {
      validateIf: (_object: object, value: unknown) => nonEmptyString(value),
    },
  )
  @MaxNormalizedLength(254, 'emailMaxLength')
  email!: string;
}

export class PurchaseItemDto {
  @IsUUID('all')
  ticketTypeId!: string;

  @IsInt()
  @Min(0)
  quantity!: number;

  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((item: unknown) =>
          typeof item === 'string' ? normalizeName(item) : item,
        )
      : value,
  )
  @IsArray()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxNormalizedLength(100, 'nameMaxLength', { each: true })
  @PassengerCountMatches()
  passengerNames!: string[];
}

export class PaymentDto {
  @ValidateBy({
    name: 'paymentToken',
    validator: {
      validate: (value: unknown): boolean => nonEmptyString(value),
    },
  })
  token!: string;
}

export class CreatePurchaseDto {
  @IsUUID('all')
  tripId!: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => ContactDto)
  contact!: ContactDto;

  @IsArray()
  @ArrayNotEmpty()
  @AtLeastOneTicket()
  @UniqueTicketTypes()
  @ValidateNested({ each: true })
  @Type(() => PurchaseItemDto)
  items!: PurchaseItemDto[];

  @IsDefined()
  @ValidateNested()
  @Type(() => PaymentDto)
  payment!: PaymentDto;
}
