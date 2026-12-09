export type TicketType = {
  id: string;
  name: string;
  priceCents: number;
  available: number;
};

export type TripSummary = {
  id: string;
  origin: string;
  destination: string;
  originTimezone: string;
  departureAt: string;
  soldOut: boolean;
  ticketTypes: TicketType[];
};

export type TripDetail = TripSummary & {
  maxTicketsPerPurchase: number;
};

export type PurchaseRequest = {
  tripId: string;
  contact: {
    name: string;
    email: string;
  };
  items: Array<{
    ticketTypeId: string;
    quantity: number;
    passengerNames: string[];
  }>;
  payment: {
    token: string;
  };
};

export type PurchaseStatus = 'CONFIRMED' | 'REJECTED';

export type SalesChannel = 'WEB' | 'POS';

export type Purchase = {
  folio: string;
  status: PurchaseStatus;
  channel: SalesChannel;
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
  items: Array<{
    ticketTypeId: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
  }>;
  totalCents: number;
  tickets?: Array<{
    id: string;
    ticketType: string;
    passengerName: string;
  }>;
  createdAt: string;
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export type OriginOption = {
  name: string;
  timezone: string;
};

export type DestinationOption = {
  name: string;
};
