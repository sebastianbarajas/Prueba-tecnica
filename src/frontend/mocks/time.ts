const OFFSET_BY_ZONE: Record<string, string> = {
  'America/Merida': '-06:00',
  'America/Cancun': '-05:00',
};

export function zoneOffset(timeZone: string): string {
  const offset = OFFSET_BY_ZONE[timeZone];
  if (!offset) {
    throw new Error(`Unknown timezone: ${timeZone}`);
  }
  return offset;
}

export function zonedWallTime(
  now: Date,
  timeZone: string,
  dayOffset: number,
  hour: number,
  minute: number,
): Date {
  const offset = zoneOffset(timeZone);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [yearText, monthText, dayText] = today.split('-');
  const shifted = new Date(
    Date.UTC(
      Number(yearText),
      Number(monthText) - 1,
      Number(dayText) + dayOffset,
    ),
  );
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const hourText = String(hour).padStart(2, '0');
  const minuteText = String(minute).padStart(2, '0');
  return new Date(
    `${year}-${month}-${day}T${hourText}:${minuteText}:00${offset}`,
  );
}

export function formatDeparture(date: Date, timeZone: string): string {
  const offset = zoneOffset(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) => {
    const value = parts.find((part) => part.type === type)?.value;
    if (!value) {
      throw new Error(`Missing date part: ${type}`);
    }
    return value;
  };
  return `${read('year')}-${read('month')}-${read('day')}T${read('hour')}:${read('minute')}:${read('second')}${offset}`;
}
