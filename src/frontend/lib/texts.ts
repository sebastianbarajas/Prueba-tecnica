const ERROR_MESSAGES = {
  VALIDATION_ERROR: 'Los datos son inválidos.',
  TRIP_NOT_FOUND: 'No se encontró el viaje.',
  TRIP_DEPARTED: 'El viaje ya salió.',
  INSUFFICIENT_CAPACITY: 'No hay cupo suficiente.',
  IDEMPOTENCY_KEY_REUSED: 'La clave de idempotencia ya se usó con otros datos.',
  IDEMPOTENCY_IN_PROGRESS: 'Hay una compra en curso con esta clave.',
  PURCHASE_NOT_FOUND: 'No se encontró la compra.',
  INTERNAL_ERROR: 'Ocurrió un error interno.',
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export const texts = {
  appTitle: 'Venta de boletos',
  appDescription: 'Búsqueda y compra de boletos de viaje',
  nav: {
    ariaLabel: 'Navegación principal',
    search: 'Buscar viajes',
    lookup: 'Consultar por folio',
  },
  search: {
    title: 'Buscar viajes',
    demoNotice:
      'Los horarios, precios y lugares son datos de demostración, no una reserva.',
    originLabel: 'Origen',
    destinationLabel: 'Destino',
    dateLabel: 'Fecha',
    originPlaceholder: 'Elige un origen',
    destinationPlaceholder: 'Elige un destino',
    destinationNeedsOrigin: 'Elige primero un origen',
    loadingOrigins: 'Cargando orígenes…',
    loadingDestinations: 'Cargando destinos…',
    searchButton: 'Buscar',
    searching: 'Buscando viajes…',
    dateBeforeToday: 'No puedes elegir una fecha anterior a hoy.',
    empty: 'No hay viajes para ese origen, destino y fecha.',
    resultsTitle: 'Resultados',
    departureLabel: 'Salida',
    soldOut: 'Agotado',
    availableCount: (count: number): string =>
      count === 1 ? '1 disponible' : `${count} disponibles`,
    buyLink: 'Comprar',
  },
  purchase: {
    title: 'Comprar boletos',
    demoNotice:
      'Esta pantalla usa datos de demostración: enviar no reserva lugares ni realiza un cobro.',
    loadingTrip: 'Cargando viaje…',
    maxPerPurchase: (count: number): string =>
      count === 1
        ? 'Máximo por compra: 1 boleto'
        : `Máximo por compra: ${count} boletos`,
    quantitiesTitle: 'Boletos',
    quantityLabel: (ticketName: string): string => `Cantidad de ${ticketName}`,
    decreaseQuantity: (ticketName: string): string =>
      `Quitar un boleto de ${ticketName}`,
    increaseQuantity: (ticketName: string): string =>
      `Agregar un boleto de ${ticketName}`,
    purchaseMaxReached:
      'No puedes sumar más boletos que el máximo de esta compra.',
    noMoreSeats: 'No hay más lugares disponibles de este tipo.',
    passengersTitle: 'Pasajeros',
    passengerLabel: (position: number, ticketName: string): string =>
      `Pasajero ${position} (${ticketName})`,
    contactTitle: 'Contacto',
    contactNameLabel: 'Nombre',
    contactEmailLabel: 'Correo',
    breakdownTitle: 'Desglose',
    totalLabel: 'Total',
    submit: 'Enviar compra',
    submitting: 'Enviando la compra…',
    simulatedResultLabel: 'Resultado de demostración',
    simulatedResultNotice:
      'Solo para recorrer el prototipo. No reserva lugares ni realiza un cobro.',
    simulatedResultOption: {
      confirmed: 'Confirmada',
      rejected: 'Pago rechazado',
      insufficient_capacity: 'Cupo insuficiente',
      departed: 'Viaje ya salido',
      invalid: 'Datos inválidos',
    },
    rejectedTitle: 'El pago fue rechazado',
    rejectedBody: 'No se realizó ningún cobro y no se emitieron boletos.',
    folioReference: (folio: string): string =>
      `Folio de referencia para soporte: ${folio}`,
    retry: 'Intentar de nuevo',
  },
  confirmed: {
    title: 'Compra confirmada',
    demoNotice:
      'Esta compra es de demostración: el folio y los boletos no son una reserva real.',
    loading: 'Cargando la compra…',
    folioLine: (folio: string): string => `Folio: ${folio}`,
    ticketsTitle: 'Boletos',
    ticketLine: (ticketType: string, passengerName: string): string =>
      `${ticketType} · ${passengerName}`,
    notConfirmed: 'Esta compra no está confirmada y no tiene boletos.',
  },
  lookup: {
    title: 'Consulta por folio',
    demoNotice:
      'Consulta de demostración. K7XM4QPA es una compra confirmada y B7NP4QRS una rechazada; no son reservas reales.',
    resultNotice:
      'Esta consulta es de demostración y no es un comprobante real.',
    folioLabel: 'Folio',
    submit: 'Consultar',
    consulting: 'Consultando la compra…',
    rejectedTitle: 'Compra rechazada',
    statusLabel: 'Estado',
    status: {
      CONFIRMED: 'Confirmada',
      REJECTED: 'Rechazada',
    },
    tripLabel: 'Viaje',
    tripLine: (origin: string, destination: string): string =>
      `${origin} → ${destination}`,
    contactLabel: 'Contacto',
    emailLabel: 'Correo',
    channelLabel: 'Canal',
    channel: {
      WEB: 'Web',
      POS: 'Punto de venta',
    },
    ticketId: (id: string): string => `Identificador: ${id}`,
    another: 'Consultar otro folio',
  },
} as const;

export function translateError(code: string): string {
  if (Object.hasOwn(ERROR_MESSAGES, code)) {
    return ERROR_MESSAGES[code as ErrorCode];
  }
  return ERROR_MESSAGES.INTERNAL_ERROR;
}
