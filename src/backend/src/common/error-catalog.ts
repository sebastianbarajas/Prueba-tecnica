export const ERROR_CATALOG = {
  VALIDATION_ERROR: {
    statusCode: 400,
    message: 'Los datos son inválidos.',
  },
  TRIP_NOT_FOUND: {
    statusCode: 404,
    message: 'No se encontró el viaje.',
  },
  PURCHASE_NOT_FOUND: {
    statusCode: 404,
    message: 'No se encontró la compra.',
  },
  NOT_FOUND: {
    statusCode: 404,
    message: 'No se encontró el recurso.',
  },
  TRIP_DEPARTED: {
    statusCode: 409,
    message: 'El viaje ya salió.',
  },
  INSUFFICIENT_CAPACITY: {
    statusCode: 409,
    message: 'No hay cupo suficiente.',
  },
  IDEMPOTENCY_KEY_REUSED: {
    statusCode: 409,
    message: 'La clave de idempotencia ya se usó con otros datos.',
  },
  IDEMPOTENCY_IN_PROGRESS: {
    statusCode: 409,
    message: 'Hay una compra en curso con esta clave.',
  },
  INTERNAL_ERROR: {
    statusCode: 500,
    message: 'Ocurrió un error interno.',
  },
} as const;

export type ErrorCode = keyof typeof ERROR_CATALOG;
