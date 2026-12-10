# Venta de boletos de viaje

Servicio de venta de boletos para viajes con cupo limitado. Vende por dos
canales a la vez: un cliente web de autoservicio y un punto de venta operado
por un cajero. El cobro externo se simula.

Incluye base de datos (PostgreSQL), API (NestJS) y cliente web (Next.js). El
punto de venta se usa directamente por la API: no tiene interfaz.

## Tecnologías

- Node.js 24, TypeScript 5.9.3
- API: NestJS 11.2.12, con class-validator y class-transformer
- Cliente: Next.js 16.5.1, React 19.3.1 y Tailwind CSS 4.3.5
- Datos: Prisma 6.19.3 y PostgreSQL 17.12
- Pruebas: Jest 30.5.2, React Testing Library 16.3.3, Supertest 7.3.2 y
  Playwright 1.65.2
- Calidad: ESLint 10.16.0 y Prettier 3.10.2

## Cómo ejecutarlo

Hay dos formas. No las levantes a la vez: las dos usan los puertos `3000` y
`3001`.

### Opción A: todo con Docker

Requisito: Docker con el daemon en marcha. No hace falta Node ni `.env`.

```bash
docker compose up --build
```

- Cliente web: http://localhost:3000
- API: http://localhost:3001/api

Al arrancar, el backend aplica las migraciones, carga el catálogo de ejemplo
si la base está vacía y libera las compras `PENDING` abandonadas. El comando
queda en primer plano; se detiene con Ctrl+C.

### Opción B: desarrollo (base en Docker, app en la consola)

Requisitos: Node.js 24 (`>=24 <25`), npm y Docker.

```bash
npm install
cp .env.example .env
docker compose up -d db
npm run db:migrate
npm run db:seed
npm run dev
```

Mismas URLs que la opción A. `npm run dev` arranca frontend y backend y
necesita `.env`. La migración y el seed solo hacen falta la primera vez; si
la base ya tiene datos, no vuelven a insertar nada.

Para detener: Ctrl+C para la app y `docker compose stop db` para la base.

### Comandos de base de datos

| Comando | Qué hace |
| --- | --- |
| `npm run db:migrate` | Aplica las migraciones pendientes |
| `npm run db:seed` | Carga el catálogo solo si las tablas están vacías. Las fechas se calculan al cargar, así que siempre hay viajes futuros |
| `npm run db:reset` | **Borra** la base `tickets`, migra y vuelve a cargar el seed. No toca `tickets_test` |

## Variables de entorno

Copia `.env.example` a `.env` (solo para la opción B). Los valores de ejemplo
sirven para el PostgreSQL local; no son credenciales reales.

| Variable | Descripción | Obligatoria |
| --- | --- | --- |
| `DATABASE_URL` | Conexión a la base de desarrollo `tickets` | Sí |
| `DATABASE_URL_TEST` | Base `tickets_test` de las pruebas. Solo acepta ese nombre | Para `npm test` |
| `BACKEND_URL` | Origen del backend al que el cliente reenvía las rutas públicas. En Docker se fija al construir la imagen (`http://backend:3001`) | Sí |
| `PORT` | Puerto del backend (por defecto `3001`) | No |
| `PAYMENT_SIMULATION_MODE` | Resultado del pago simulado: `approve` (por defecto), `decline` o `fail` | No |
| `PAYMENT_TIMEOUT_MS` | Tiempo límite del cobro en milisegundos (por defecto `5000`) | No |

## Probar el punto de venta

El cliente web no expone `/api/pos/*`. El punto de venta se prueba contra la
API en el puerto `3001`.

**Con Postman.** Importa `docs/postman/cashier.postman_collection.json` y
ejecuta sus cinco peticiones en orden: buscar viajes, ver el detalle, comprar,
reintentar con la misma clave y consultar el folio. La colección calcula la
fecha, guarda los identificadores entre peticiones y genera la clave de
idempotencia.

**Con `curl`:**

1. Busca un viaje y toma su `id` y el `id` de un tipo de boleto:

   ```bash
   curl "http://localhost:3001/api/trips?origin=Mérida&destination=Cancún&date=2026-12-10"
   ```

2. Compra con una clave de idempotencia (8 a 64 caracteres: letras, números,
   `-` o `_`):

   ```bash
   curl -X POST http://localhost:3001/api/pos/purchases \
     -H 'Content-Type: application/json' \
     -H 'Idempotency-Key: pos-ejemplo-0001' \
     -d '{
       "tripId": "<id del viaje>",
       "contact": { "name": "Ana López", "email": "ana@example.com" },
       "items": [
         { "ticketTypeId": "<id del tipo>", "quantity": 1, "passengerNames": ["Ana López"] }
       ],
       "payment": { "token": "tok_simulated" }
     }'
   ```

   Responde `201` con el folio, el estado y los boletos. Con la misma clave y
   los mismos datos devuelve la misma compra.

3. Consulta la compra por folio: `GET /api/purchases/<folio>`.

Usa una fecha con viajes futuros: el seed los crea a partir del día en que se
carga.

## Probar un pago rechazado

El modo de pago es global y se lee al arrancar el backend.

- **Opción B:** cambia `PAYMENT_SIMULATION_MODE` en `.env` a `decline` o
  `fail` y reinicia `npm run dev`.
- **Opción A:** el compose fija `approve` y no lee `.env`. Cambia
  `PAYMENT_SIMULATION_MODE` en el servicio `backend` de `docker-compose.yml` y
  ejecuta `docker compose up -d backend`.

La compra queda `REJECTED`, sin boletos, y los lugares vuelven al cupo.

## Pruebas

```bash
npm test             # unitarias, integración y concurrencia
npm run test:e2e     # flujo principal en el navegador (Playwright)
npm run lint
npm run format:check
```

- `npm test` necesita el contenedor `db` en marcha y `DATABASE_URL_TEST` en
  `.env`. Si `tickets_test` no existe, la crea y la migra. No toca la base de
  desarrollo.
- `npm run test:e2e` no levanta servidores: necesita la app en
  http://localhost:3000 con el pago en `approve` (la opción A sirve tal cual).
  Usa Chromium; si falta el navegador:
  `npx playwright install --only-shell chromium`.

## Problemas comunes y limitaciones

- **Puerto `5432` ocupado** por otro PostgreSQL: `docker compose up -d db` no
  puede publicar la base. Detén ese servicio.
- **Puertos `3000` o `3001` ocupados**: las opciones A y B no pueden correr a
  la vez. Detén una antes de levantar la otra.
- `docker compose down -v` borra el volumen de la base y con él los datos.
- El arranque de Docker se probó con la base ya sembrada, no con un volumen
  vacío.

## Documentación técnica

Resumen de lo que hace el código hoy. El detalle y las alternativas
descartadas están en
[`docs/engineering-decisions.md`](docs/engineering-decisions.md) (las
referencias `DEC-xxx` apuntan ahí).

### Modelo de datos

Lugares, viajes, tipos de boleto, compras, partidas de compra y boletos. El
cupo es el contador `available` de cada tipo de boleto (DEC-017). La base
impone con `CHECK`: origen distinto de destino; precio, capacidad, cantidad y
máximo por compra mayores que cero; y `available` entre 0 y la capacidad. El
folio es único y la clave de idempotencia es única por canal. Los boletos se
crean al confirmar la compra.

```mermaid
erDiagram
    Location ||--o{ Trip : origen
    Location ||--o{ Trip : destino
    Trip ||--o{ TicketType : tipos
    Trip ||--o{ Purchase : compras
    Purchase ||--o{ PurchaseItem : partidas
    TicketType ||--o{ PurchaseItem : cupo
    Purchase ||--o{ Ticket : "se crean al confirmar"
    TicketType ||--o{ Ticket : tipo
    Location {
        string name
        string timezone "zona del lugar"
    }
    Trip {
        string originId "distinto del destino"
        int maxTicketsPerPurchase "defecto 10 y mayor que 0"
    }
    TicketType {
        int priceCents "mayor que 0"
        int capacity "mayor que 0"
        int available "cupo de 0 hasta capacity"
    }
    Purchase {
        string folio "único de 8 caracteres"
        string channel "WEB o POS"
        string status "PENDING o CONFIRMED o REJECTED"
        string idempotencyKey "única junto con el canal"
    }
    PurchaseItem {
        int quantity "mayor que 0"
    }
    Ticket {
        string passengerName
    }
```

### Decisiones de arquitectura y diseño

- Un backend NestJS, un cliente Next.js y PostgreSQL (DEC-001, DEC-022). Solo
  el backend accede a la base.
- Cada canal tiene su ruta (`/api/web/purchases` y `/api/pos/purchases`) y
  ambas usan el mismo servicio de compra; el canal lo fija la ruta (DEC-003).
- La compra se hace en dos pasos (DEC-016, DEC-018):
  1. En una transacción, una actualización condicional descuenta el cupo de
     cada tipo y la compra queda `PENDING`.
  2. Fuera de la transacción se cobra, con tiempo límite. Si se aprueba, pasa
     a `CONFIRMED` y se emiten los boletos. Si se rechaza o falla, pasa a
     `REJECTED` y se devuelven los lugares.
- Al arrancar, el backend libera las compras `PENDING` abandonadas.
- La entrada se valida en el borde. Los errores responden con un código
  estable y un mensaje en español, sin trazas internas (DEC-013).

```mermaid
flowchart TD
    web["Cliente web (Next.js)"] --> webApi["POST /api/web/purchases"]
    pos["Punto de venta"] --> posApi["POST /api/pos/purchases"]
    webApi --> validar{"¿Entrada válida?"}
    posApi --> validar
    validar -->|no| error["Error con código estable, en español"]
    validar -->|sí| reserva["Descuenta el cupo; compra PENDING"]
    reserva -->|sin cupo| sinCupo["Rechazo sin cobro ni registro"]
    reserva --> cobro["Cobro simulado con tiempo límite"]
    cobro -->|aprobado| confirmada["CONFIRMED y boletos"]
    cobro -->|rechazo, falla o tiempo agotado| rechazada["REJECTED y devolución de lugares"]
```

### Supuestos

- Los viajes vienen del seed; no hay pantalla para darlos de alta.
- Precios en MXN, mayores que cero. Se vende hasta la hora exacta de salida.
- La búsqueda por fecha usa el día local de la zona horaria del origen
  (DEC-009).
- No hay autenticación: el canal registrado no es confiable y quien conoce un
  folio puede consultar esa compra (DEC-003, DEC-008).
- El modo de pago simulado es global; cambiarlo exige reiniciar el backend.
  La interfaz envía un token de pago fijo y no lo captura (DEC-018).

### Casos límite

- **Cupo insuficiente**, aunque sea en un solo tipo de una compra mixta: se
  rechaza la compra completa, sin cobro ni registro.
- **Carrera por el último lugar** entre ambos canales: solo una compra
  confirma; nunca se supera la capacidad.
- **Reintentos:** la misma clave de idempotencia con los mismos datos devuelve
  la compra original. Con otros datos, o mientras el cobro sigue en curso,
  responde conflicto.
- **Pago rechazado o sin respuesta a tiempo:** la compra queda `REJECTED`, sin
  boletos, y libera los lugares. La interfaz indica que no hubo cobro y
  permite reintentar sin volver a capturar los datos.
- **Viaje ya salido:** la API rechaza la compra.
- **Búsqueda** sin coincidencias, con un lugar inexistente o con fecha pasada:
  lista vacía.

### Riesgos técnicos

- El contador `available` duplica un dato que podría calcularse a partir de
  los boletos (DEC-016).
- El barrido de compras `PENDING` al arrancar asume una sola instancia del
  backend. Si una compra cuyo cobro ya se aprobó quedara `PENDING`, el barrido
  la liberaría; con el simulador eso no ocurre (DEC-016, DEC-020).
- Las horas se interpretan en la zona del origen dentro de la base (DEC-009).
- El catálogo de códigos de error está repetido en la API y en el cliente
  (DEC-013).
- En Docker, `BACKEND_URL` queda fijado al construir la imagen del frontend
  (DEC-022).
- Sin autenticación, el folio es la única protección de la consulta (DEC-008).

### Consideraciones postergadas

Autenticación del cajero, conciliación de cobros ambiguos, límite de
frecuencia en la consulta por folio, caducidad de las claves de idempotencia e
internacionalización (detalle en la sección 7 de las decisiones de
ingeniería). Tampoco se incluyen interfaz de punto de venta, cancelaciones,
reembolsos, asientos numerados ni un proveedor de pago real.
