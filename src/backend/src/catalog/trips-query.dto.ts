import { IsNotEmpty, ValidateBy } from 'class-validator';

export class TripsQueryDto {
  @IsNotEmpty()
  origin!: string;

  @IsNotEmpty()
  destination!: string;

  @IsNotEmpty()
  @IsCalendarDate()
  date!: string;
}

function IsCalendarDate(): PropertyDecorator {
  return ValidateBy({
    name: 'isCalendarDate',
    validator: {
      validate: (value: unknown): boolean => isCalendarDate(value),
    },
  });
}

function isCalendarDate(value: unknown): boolean {
  if (value === undefined || value === null || value === '') {
    return true;
  }
  if (typeof value !== 'string') {
    return false;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}
