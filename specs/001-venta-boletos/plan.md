# Plan 001 — Venta de boletos de viaje con cupo limitado

> Estado: **Aprobado** (2026-12-09). Decisiones DEC-016 a DEC-022 en
> `docs/engineering-decisions.md`.
> Fuentes: `docs/constitution.md`, `specs/001-venta-boletos/spec.md`
> (RF-1 a RF-70), `docs/enunciado.md`.

## 1. Resumen

Un backend NestJS expone una API REST sobre PostgreSQL (vía Prisma) y un
frontend Next.js la consume. Los dos canales de venta (web y punto de venta)
entran por controladores distintos que delegan en un único servicio de compra,
el único lugar donde se aparta y descuenta cupo. El cupo se protege con una
actualización condicional sobre un contador por tipo de boleto, respaldada por
restricciones `CHECK`. El cobro ocurre fuera de transacción, con la compra en
un estado interno *PENDING* que reserva lugares y clave de idempotencia. El
pago se simula detrás de una interfaz reemplazable.

## 2. Arquitectura

```mermaid
flowchart LR
    U[Navegador] --> FE[Frontend Next.js<br/>src/frontend]
    C[Cajero<br/>colección Postman] -->|/api/pos/*| BE
    FE -->|"/api/* (rewrite)"| BE[Backend NestJS<br/>src/backend]
    BE -->|Prisma| DB[(PostgreSQL)]
    BE --> PG[PaymentGateway<br/>simulado]
```

### 2.1 Módulos del backend (`src/backend/src`)

| Módulo | Responsabilidad | RF |
| --- | --- | --- |
| `prisma` | `PrismaService` (cliente único, ciclo de vida) | — |
| `common` | `ValidationPipe` global con mensajes en español, filtro global de excepciones con el cuerpo de error uniforme, catálogo de códigos de error, `DomainError` | RF-2, RF-35 |
| `catalog` | `GET /origins`, `GET /destinations`, `GET /trips`, `GET /trips/:tripId`; consulta de disponibilidad y formato de horas | RF-1 a RF-10, RF-47 a RF-49 |
| `purchases` | `WebPurchasesController`, `PosPurchasesController`, `PurchaseLookupController`; `PurchasesService` (flujo de compra), `PurchaseSweeper` (barrido al arrancar), utilidades de folio, huella y máscara de correo | RF-11 a RF-34, RF-51 a RF-54, RF-56, RF-57, RF-60, RF-62 a RF-67, RF-70 |
| `payments` | Interfaz `PaymentGateway` y `SimulatedPaymentGateway` (lee `PAYMENT_SIMULATION_MODE`); el tiempo límite lo aplica `PurchasesService` | RF-16, RF-36, RF-44, RF-45, RF-58, RF-59 |

Reglas de capas (constitución, punto 6): los controladores validan con DTO y
delegan; la lógica vive en los servicios; solo `PrismaService` accede a datos.

### 2.2 Frontend (`src/frontend`)

| Pieza | Responsabilidad | RF |
| --- | --- | --- |
| `app/page.tsx` (búsqueda) | Listas dependientes de origen y destino, fecha mínima hoy, resultados con tipos, precio, disponibilidad y agotado | RF-37, RF-50, RF-68, RF-4, RF-5, RF-40 |
| `app/trips/[tripId]/page.tsx` (compra) | Cantidades por tipo con tope del máximo por compra, contacto, pasajeros, desglose y total, envío, pantalla de rechazo con reintento | RF-38, RF-39, RF-61, RF-40, RF-42, RF-55, RF-69 |
| `app/purchases/[folio]/page.tsx` (resultado y consulta) | Folio, estado, boletos | RF-41, RF-43 |
| `app/purchases/page.tsx` | Formulario de consulta por folio | RF-43 |
| `lib/api` | Único módulo de acceso a datos (mocks en el prototipo, cliente HTTP después); genera y conserva la clave de idempotencia por intento | RF-28, RF-29, RF-69 |
| `lib/texts.ts` | Textos de la interfaz y traducción de códigos de error (DEC-012, DEC-013) | RNF-3, RF-42 |
| `lib/payment-token.ts` | Punto único que obtiene el token de pago (fijo `tok_simulated`) | RF-36 |

Las páginas son componentes de cliente: `lib/api` hace `fetch` relativo a
`/api` desde el navegador y Next.js lo reenvía al backend (`rewrites`). No se
usan componentes de servidor para datos ni *Server Actions*. El reenvío cubre
solo las rutas públicas (`/api/origins`, `/api/destinations`, `/api/trips`,
`/api/web/purchases`, `/api/purchases/:folio`); `/api/pos/*` no se reenvía.

El mapa detallado de pantallas y estados se define en la fase de Prototipo.

## 3. Modelo de datos (DEC-017)

```mermaid
erDiagram
    Location ||--o{ Trip : "origen / destino"
    Trip ||--|{ TicketType : ofrece
    Trip ||--o{ Purchase : recibe
    Purchase ||--|{ PurchaseItem : detalle
    TicketType ||--o{ PurchaseItem : ""
    Purchase ||--o{ Ticket : "emite (solo CONFIRMED)"
    TicketType ||--o{ Ticket : ""
```

| Tabla | Columnas | Restricciones e índices |
| --- | --- | --- |
| `Location` | `id` uuid, `name`, `timezone` (IANA) | `name` único |
| `Trip` | `id` uuid, `originId`, `destinationId`, `departureAt` timestamptz, `maxTicketsPerPurchase` (def. 10) | `CHECK originId <> destinationId`, `CHECK maxTicketsPerPurchase > 0`; índice (`originId`, `destinationId`, `departureAt`) |
| `TicketType` | `id` uuid, `tripId`, `name`, `priceCents`, `capacity`, `available` | único (`tripId`, `name`); `CHECK priceCents > 0`, `CHECK capacity > 0`, `CHECK available >= 0`, `CHECK available <= capacity` |
| `Purchase` | `id` uuid, `folio` char(8), `tripId`, `channel` (`WEB`/`POS`), `status` (`PENDING`/`CONFIRMED`/`REJECTED`), `idempotencyKey`, `requestHash`, `contactName`, `contactEmail`, `totalCents`, `createdAt`, `updatedAt` | `folio` único; único (`channel`, `idempotencyKey`); índice (`status`, `createdAt`) |
| `PurchaseItem` | `purchaseId`, `ticketTypeId`, `quantity`, `unitPriceCents` | PK (`purchaseId`, `ticketTypeId`); `CHECK quantity > 0` |
| `Ticket` | `id` uuid, `purchaseId`, `ticketTypeId`, `passengerName` | índice `purchaseId` |

- Los `CHECK` se añaden en una migración SQL editada a mano (Prisma no los
  declara).
- Invariante probado: para cada tipo,
  `available + boletos confirmados + cantidades en PENDING = capacity`.
- Capacidad del viaje = suma de capacidades de sus tipos (RF-9); agotado =
  ningún tipo con `available > 0` (RF-5).

### 3.1 Seed

Fechas relativas al momento de carga, para que la demo siempre tenga viajes
futuros. Solo carga si la base está vacía; `npm run db:reset` borra la base,
aplica migraciones y vuelve a cargarlo.

| Dato | Demuestra |
| --- | --- |
| Lugares: Mérida y Campeche (`America/Merida`), Cancún (`America/Cancun`) | Dos zonas horarias reales (DEC-009) |
| Rutas Mérida ↔ Cancún, Mérida ↔ Campeche y Campeche → Cancún, varios viajes al día durante los próximos 7 días | Búsquedas con resultados y destinos distintos por origen (RF-50) |
| La mayoría con General (30 lugares, $650) y Preferente (10 lugares, $950); algunos solo General | Compras mixtas (RF-11) y viajes de un solo tipo (RF-8) |
| Viaje Mérida → Cancún a las 23:30 hora de Mérida (00:30 del día siguiente en Cancún) | Fecha interpretada en la zona del origen (RF-1) |
| Viaje de capacidad mínima (2 generales y 1 preferente) | Agotado y conflicto por cupo en vivo (RF-5, RF-24) |
| Viaje agotado con sus compras confirmadas sembradas | Agotado visible desde el inicio (RF-5), respetando el invariante del contador |
| Un viaje que sale hoy en 2 horas y otro que salió hace 2 horas | Inclusión y exclusión en la búsqueda de hoy (RF-3); `TRIP_DEPARTED` desde Postman (RF-23) |

## 4. Contratos de la API (DEC-019)

Prefijo `/api`. Errores con cuerpo `{ "error": { "code", "message", "details"? } }`
y mensaje en español (RF-35).

| Método y ruta | Respuesta correcta | Errores |
| --- | --- | --- |
| `GET /origins` | 200 `[{ name, timezone }]` | — |
| `GET /destinations?origin=` | 200 `[{ name }]` (lista vacía si el origen no existe) | 400 si falta `origin` |
| `GET /trips?origin=&destination=&date=YYYY-MM-DD` | 200 `[TripSummary]` (vacía sin coincidencias, RF-49) | 400 `VALIDATION_ERROR` (RF-2) |
| `GET /trips/:tripId` | 200 `TripDetail` | 404 `TRIP_NOT_FOUND` (también con un id mal formado) |
| `POST /web/purchases` | 201 `Purchase` (`CONFIRMED` o `REJECTED`) | 400, 404 `TRIP_NOT_FOUND`, 409 `TRIP_DEPARTED` / `INSUFFICIENT_CAPACITY` / `IDEMPOTENCY_KEY_REUSED` / `IDEMPOTENCY_IN_PROGRESS` |
| `POST /pos/purchases` | Igual que web; el canal lo fija la ruta (RF-17) | Igual |
| `GET /purchases/:folio` | 200 `Purchase` | 404 `PURCHASE_NOT_FOUND` (también folio mal formado o en *PENDING*) |

Todas las rutas pueden responder 500 `INTERNAL_ERROR` sin trazas.

### 4.1 Formas

```jsonc
// TripSummary (búsqueda) y TripDetail (detalle; añade maxTicketsPerPurchase)
{
  "id": "uuid",
  "origin": "Mérida",
  "destination": "Cancún",
  "originTimezone": "America/Merida",
  "departureAt": "2026-12-10T08:30:00-06:00",
  "soldOut": false,
  "maxTicketsPerPurchase": 10,
  "ticketTypes": [
    { "id": "uuid", "name": "General", "priceCents": 50000, "available": 12 }
  ]
}

// Solicitud de compra; encabezado Idempotency-Key: [A-Za-z0-9_-]{8,64}
{
  "tripId": "uuid",
  "contact": { "name": "Ana López", "email": "ana@gmail.com" },
  "items": [
    { "ticketTypeId": "uuid", "quantity": 2, "passengerNames": ["Ana López", "Luis Pérez"] }
  ],
  "payment": { "token": "tok_simulated" }
}

// Purchase (respuesta de compra y de consulta)
{
  "folio": "K7XM4QPA",
  "status": "CONFIRMED",            // o "REJECTED"
  "channel": "WEB",                 // o "POS"
  "trip": { "id": "uuid", "origin": "…", "destination": "…",
            "originTimezone": "…", "departureAt": "…" },
  "contact": { "name": "ANA LÓPEZ", "email": "a***@gmail.com" },
  "items": [{ "ticketTypeId": "uuid", "name": "General", "quantity": 2, "unitPriceCents": 50000 }],
  "totalCents": 100000,
  "tickets": [{ "id": "uuid", "ticketType": "General", "passengerName": "ANA LÓPEZ" }],
  "createdAt": "…"
}
```

`tickets` solo aparece con `CONFIRMED` (RF-33).

### 4.2 Validación en el borde

- DTO con `class-validator`; `class-transformer` normaliza antes de validar
  (RF-65): nombres recortados, espacios internos reducidos a uno, forma
  Unicode NFC y mayúsculas (`" ana   lópez "` → `"ANA LÓPEZ"`); correo
  recortado y en minúsculas. Lo que se valida, se guarda y entra en la huella
  es el valor normalizado.
- Compra: `tripId` uuid; nombre y correo obligatorios, correo válido, nombre
  ≤ 100 y correo ≤ 254 (RF-18, RF-66); `items` no vacío, `quantity` entero
  ≥ 0, `passengerNames.length === quantity`, nombres no vacíos ≤ 100 (RF-19,
  RF-20); total de boletos > 0 (RF-63); sin `ticketTypeId` repetido (RF-64);
  `payment.token` obligatorio (RF-36); `Idempotency-Key` obligatoria y con
  formato (RF-28).
- Reglas que dependen de la base (tipo que no pertenece al viaje, máximo por
  compra, viaje inexistente o salido) las valida el servicio (RF-20, RF-21,
  RF-22, RF-23).
- Búsqueda: los tres parámetros obligatorios; `date` debe ser una fecha de
  calendario válida (RF-2).
- Folio: se normaliza (sin espacios exteriores, en mayúsculas) antes de
  buscar (RF-60).

## 5. Flujo de compra (DEC-014, DEC-016, DEC-018, DEC-020)

```mermaid
sequenceDiagram
    participant Ctl as Controlador (web o POS)
    participant S as PurchasesService
    participant DB as PostgreSQL
    participant P as PaymentGateway
    Ctl->>S: DTO validado + canal
    S->>DB: buscar compra por (canal, clave)
    alt existe CONFIRMED/REJECTED con la misma huella
        S-->>Ctl: compra original (RF-29)
    else existe con otra huella
        S-->>Ctl: 409 IDEMPOTENCY_KEY_REUSED (RF-30)
    else existe PENDING
        S-->>Ctl: 409 IDEMPOTENCY_IN_PROGRESS (RF-70)
    end
    S->>DB: leer viaje y tipos (404, salido, tipos del viaje, máximo)
    Note over S,DB: Transacción 1
    S->>DB: UPDATE available = available - n WHERE available >= n (por tipo, en orden de id)
    S->>DB: INSERT Purchase PENDING + PurchaseItem
    Note over S,DB: Si un UPDATE afecta 0 filas: rollback, 409 INSUFFICIENT_CAPACITY
    S->>P: charge(total, MXN, folio, clave, token) con tiempo límite
    Note over S,DB: Transacción 2 (solo si sigue PENDING)
    alt aprobado
        S->>DB: status CONFIRMED + INSERT Ticket por pasajero
    else rechazado, error o tiempo límite
        S->>DB: status REJECTED + devolver lugares
    end
    S-->>Ctl: 201 Purchase
```

- Huella de la solicitud (RF-51): SHA-256 de la representación canónica de
  viaje, contacto e ítems ya normalizados (RF-65), más la huella del token.
  Reglas de la representación canónica: se descartan los tipos con cantidad 0
  y los demás se ordenan por id del tipo; se respeta el orden de los
  pasajeros dentro de cada tipo. Así, el orden de los tipos, los tipos en cero,
  los espacios y las mayúsculas no producen un conflicto falso. El token nunca
  se guarda en claro (RF-46).
- Choque con la restricción única (`channel`, `idempotencyKey`) al insertar
  en la transacción 1: se revierte y se resuelve como la búsqueda inicial
  (RF-31).
- Choque con la restricción única del folio: se genera otro, hasta 3 intentos
  (RF-13).
- La hora de salida se comprueba solo antes de la transacción 1 (RF-23,
  DEC-014).
- Barrido al arrancar: compras *PENDING* con más de
  `PAYMENT_TIMEOUT_MS` + 30 s; devuelve lugares y las borra (DEC-020).

## 6. Búsqueda y zonas horarias (DEC-009, DEC-022)

- La búsqueda filtra en PostgreSQL con una consulta parametrizada:
  `departureAt >= (date::timestamp AT TIME ZONE origin.timezone)`,
  `departureAt < ((date + 1)::timestamp AT TIME ZONE origin.timezone)` y
  `departureAt > now()` (RF-1, RF-3).
- Orígenes y destinos: lugares con al menos un viaje con
  `departureAt > now()`, aunque esté agotado (RF-47, RF-48).
- La respuesta formatea `departureAt` con el desfase del origen usando
  `Intl` (RF-6).

## 7. Pago (DEC-018, DEC-020)

- `PaymentGateway.charge({ amountCents, currency, reference, idempotencyKey, paymentToken })`
  → `APPROVED` | `DECLINED`; una excepción o el tiempo límite se tratan como
  falla (RF-58).
- `SimulatedPaymentGateway`: `PAYMENT_SIMULATION_MODE` = `approve`
  (por defecto) | `decline` | `fail` (error inmediato) (RF-44, RF-45, RF-59).
- Tiempo límite `PAYMENT_TIMEOUT_MS` (5000 por defecto).
- Las pruebas inyectan un proveedor falso por caso.

## 8. Estrategia de pruebas (DEC-021)

| Nivel | Ubicación | Herramienta |
| --- | --- | --- |
| Unitarias backend | `src/backend/test/unit` | Jest |
| Unitarias frontend | `src/frontend/test/unit` | Jest + React Testing Library |
| Integración (API) | `src/backend/test/integration` | Jest + Supertest + PostgreSQL real (`tickets_test`) |
| Concurrencia | `src/backend/test/concurrency` | Jest + PostgreSQL real |
| E2E (una sola) | `tests/e2e` | Playwright |

Prueba de concurrencia (RNF-1): un tipo con capacidad pequeña (p. ej. 5) y
decenas de compras simultáneas repartidas entre `/web/purchases` y
`/pos/purchases`; se espera exactamente 5 confirmadas, `available = 0`,
5 boletos y el resto 409 `INSUFFICIENT_CAPACITY`. Variante con compras
mixtas de dos tipos (orden de bloqueo) y variante con la misma clave
simultánea (una sola compra, RF-31).

## 9. Ejecución local y configuración (DEC-022)

| Modo | Comandos |
| --- | --- |
| Completo (evaluación) | `docker compose up --build` → frontend `:3000`; backend publicado solo en `127.0.0.1:3001` (para la colección del cajero); PostgreSQL `:5432` |
| Desarrollo | `docker compose up -d db`, `npm install`, `npm run db:migrate`, `npm run db:seed`, `npm run dev`; `npm run db:reset` para recargar el seed con fechas actuales |
| Pruebas | `docker compose up -d db`, `npm test`, `npm run test:e2e` |
| Calidad | `npm run lint`, `npm run format:check` |

Variables (`.env.example`): `DATABASE_URL`, `DATABASE_URL_TEST`, `PORT`,
`BACKEND_URL`, `PAYMENT_SIMULATION_MODE`, `PAYMENT_TIMEOUT_MS`.

Estructura: npm workspaces (`src/backend`, `src/frontend`), `src/database`
(`schema.prisma`, `migrations/`, `seed.ts`, `init/create-test-db.sql`),
`tests/e2e`, `docs/postman/`. Versiones exactas en la tarea de arranque.

## 10. Decisiones del plan

| Decisión | Tema | Alternativa descartada principal |
| --- | --- | --- |
| DEC-016 | Apartado por actualización condicional y compra *PENDING* | Bloqueo pesimista; tabla aparte de apartados |
| DEC-017 | Modelo de datos | Lugares como texto; `Decimal`; ids autoincrementales |
| DEC-018 | Pasarela reemplazable con modo simulado por configuración | Valores de pago por compra (DEC-010); tarjeta en el contrato |
| DEC-019 | Contratos de la API | Lugares por UUID; clave en el cuerpo; 402 para rechazo |
| DEC-020 | Parámetros operativos | Barrido periódico; `Math.random` |
| DEC-021 | Estrategia de pruebas | Base simulada o SQLite |
| DEC-022 | Estructura, herramientas y ejecución | Solo base de datos en Docker; librería de fechas |

## 11. Matriz de trazabilidad

Tipos: U = unitaria, UF = unitaria de frontend, I = integración (API),
C = concurrencia, E2E.

| RF | Componente | Prueba prevista |
| --- | --- | --- |
| RF-1, RF-3 | `catalog` (consulta por rango local) | I: día local, viaje cerca de medianoche, viaje ya salido excluido |
| RF-2 | DTO de búsqueda | I: parámetro faltante o fecha inválida → 400 |
| RF-4, RF-5, RF-9 | `catalog` | I: tipos con precio y disponibles; agotado solo si ningún tipo tiene lugares |
| RF-6, RF-7 | `catalog` | I: detalle con hora local y máximo; id inexistente → 404 |
| RF-8, RF-10 | Esquema y seed | I: viaje con ≥ 1 tipo; máximo por defecto 10 |
| RF-47, RF-48 | `catalog` | I: solo lugares con viajes futuros, incluidos agotados |
| RF-49 | `catalog` | I: lugar inexistente o fecha pasada → lista vacía |
| RF-11, RF-12, RF-14, RF-15 | `PurchasesService` | I: compra mixta confirmada con un boleto por pasajero y total correcto; U: cálculo del total |
| RF-13 | Utilidad de folio | U: longitud, alfabeto, sin ambiguos; I: reintento ante colisión |
| RF-16 | `PurchasesService` → `PaymentGateway` | U/I: el proveedor falso recibe el total |
| RF-17 | Controladores por canal | I: canal según la ruta, ignorando el cuerpo |
| RF-18 a RF-20, RF-63 a RF-66 | DTO de compra y `PurchasesService` | I: cada rechazo de validación → 400 con detalle; U: normalización de nombres (espacios, NFC, mayúsculas) y correo (minúsculas) |
| RF-21, RF-22, RF-23 | `PurchasesService` | I: exceso del máximo → 400; viaje inexistente → 404; viaje salido → 409 |
| RF-24, RF-25 | Transacción 1 | I: cupo insuficiente (también mixto) → 409, sin registro y sin llamar al proveedor |
| RF-26, RF-54, RF-57 | Transacción 2 | I: rechazo → 201 `REJECTED`, sin boletos, lugares devueltos |
| RF-27, RF-56 | Actualización condicional + `CHECK` | C: compras simultáneas por ambos canales; I: compra en cobro ocupa lugares |
| RF-28 | Controladores | I: sin clave → 400 |
| RF-29, RF-30, RF-51 | `PurchasesService` (huella) | I: reintento igual devuelve la original; con otros datos → 409; U: huella canónica (orden de tipos y tipos en cero no cambian la huella; otro pasajero, cantidad o token sí) |
| RF-31 | Restricción única (`channel`, `idempotencyKey`) | C: misma clave simultánea → una sola compra |
| RF-52, RF-53, RF-70 | `PurchasesService` | I: clave en *PENDING* → 409; tras error sin registro se procesa como nueva |
| RF-67 | Restricción única por canal | I: misma clave en web y POS → dos compras |
| RF-32, RF-33, RF-34 | `PurchaseLookupController` | I: consulta de confirmada y rechazada; folio inexistente → 404 |
| RF-60, RF-62 | Normalización de folio, máscara de correo | U: máscara; I: folio con minúsculas y espacios |
| RF-35 | Filtro global de excepciones | I: cuerpo uniforme en 400, 404, 409 y 500, sin trazas |
| RF-36, RF-46 | DTO de compra, huella | I: sin token → 400; el token no se persiste en claro |
| RF-44, RF-45, RF-59 | `SimulatedPaymentGateway` | U: cada modo |
| RF-58 | Tiempo límite en `PurchasesService` | I: proveedor falso que no responde o falla → `REJECTED` y lugares devueltos |
| RF-37, RF-50, RF-68 | Página de búsqueda | UF: listas dependientes y fecha mínima; E2E: búsqueda |
| RF-38, RF-41, RF-43 | Páginas de compra y de consulta | E2E: comprar, ver el folio, consultarlo |
| RF-39, RF-61 | Página de compra | UF: tope del máximo; desglose y total |
| RF-40 | Páginas | UF: estado de carga y botón deshabilitado |
| RF-42 | `lib/texts.ts` | UF: mensaje por código de error |
| RF-55, RF-69 | Página de compra | UF: pantalla de rechazo y reintento con clave nueva |
| RNF-1, RNF-2 | Flujo de compra | C e I: invariante del contador |

## 12. Riesgos

- El contador duplica un dato derivable; se cubre con la prueba del
  invariante (DEC-016).
- El barrido podría borrar una compra cuyo cobro sí se aprobó; imposible con
  el simulador y su tiempo límite, se asume una sola instancia (DEC-016,
  DEC-020).
- Conversiones de zona horaria; pruebas cerca de la medianoche (DEC-009).
- Catálogo de códigos de error duplicado entre backend y frontend (DEC-013).
- `BACKEND_URL` debe pasarse al construir el frontend en Docker (DEC-022).
- Sin autenticación: canal no confiable y folio como única protección
  (DEC-003, DEC-008).

## 13. Postergado

Autenticación del cajero, conciliación de cobros ambiguos, límite de
frecuencia, caducidad de claves de idempotencia, i18n (ver
`docs/engineering-decisions.md`, sección 7).
