# Venta de boletos de viaje

Servicio de venta de boletos con cupo limitado, por dos canales: un cliente web
y un punto de venta. El cobro externo se simula. Este README describe cómo
ejecutar el proyecto en local. Las migraciones ya están en el repositorio.
El flujo de compra de la API todavía no está implementado.

## 1. Tecnologías

Versiones fijadas en T1. T12 añadió class-validator y class-transformer.

- Node.js 24 y npm
- TypeScript 5.9.3
- NestJS 11.2.12 (API en el puerto 3001, prefijo `/api`)
- class-validator 0.15.1 y class-transformer 0.5.1 (validación de la API)
- Next.js 16.5.1, React 19.3.1 y Tailwind CSS 4.3.5 (cliente en el puerto 3000)
- Prisma 6.19.3 y PostgreSQL 17.12
- Jest 30.5.2, Supertest 7.3.2 y Playwright 1.65.2
- ESLint 10.16.0 y Prettier 3.10.2

## 2. Prerrequisitos

- Node.js 24 (`engines` del proyecto: `>=24 <25`)
- npm
- Docker, con el daemon en marcha

## 3. Instalación

```bash
npm install
cp .env.example .env
```

**Verificado** (2026-12-09): `npm install` terminó con código 0.

## 4. Variables de entorno

Copia `.env.example` a `.env`. Los valores de ejemplo solo sirven para el
PostgreSQL local de Docker Compose. No son credenciales de producción.

| Variable | Descripción | Obligatoria |
| --- | --- | --- |
| `DATABASE_URL` | Conexión de desarrollo. La migración y el backend la usan: Prisma conecta al arrancar | Sí |
| `DATABASE_URL_TEST` | Base `tickets_test` de las pruebas de integración y concurrencia. `npm test` la exige y solo acepta ese nombre de base | Sí, para `npm test` |
| `PORT` | Puerto del backend. Por defecto `3001` | No |
| `BACKEND_URL` | Origen del backend para el reenvío del frontend | La usan T32 y T36; todavía no se usa |
| `PAYMENT_SIMULATION_MODE` | `approve`, `decline` o `fail` | Desde T17 la lee `SimulatedPaymentGateway` al cobrar; sin valor, aprueba. `decline` devuelve `DECLINED` y `fail` lanza un error; `PurchasesService` registra esa compra como `REJECTED` |
| `PAYMENT_TIMEOUT_MS` | Tiempo límite del cobro, en milisegundos. Por defecto 5000 | No. Desde T25 la lee `PurchasesService` al cobrar. Si el proveedor no responde a tiempo, la compra queda `REJECTED` y se devuelven los lugares |

`npm run dev` lee `.env` con `node --env-file`. Sin ese archivo el comando no
arranca.

## 5. Servicios locales

`docker-compose.yml` define solo el servicio `db` (PostgreSQL 17.12). Los
servicios de backend y frontend en Docker llegan en T36.

```bash
docker compose up -d db
```

- Imagen: `postgres:17.12`
- Puerto: `5432`
- Base, usuario y contraseña: `tickets`
- Los datos persisten en el volumen `tickets-db`
- `src/database/init/create-test-db.sql` está montado en
  `docker-entrypoint-initdb.d`. PostgreSQL lo ejecuta solo cuando el directorio
  de datos está vacío

**Verificado** (2026-12-09): el contenedor quedó `healthy` y
`postgres --version` respondió `PostgreSQL 17.12`.

Para detenerlo: `docker compose stop db`. **Inspeccionado:** el servicio `db`
está en el compose; este comando de parada no se ejecutó en T1.

`docker compose down -v` borra el volumen. No hace falta en el arranque.

## 6. Base de datos

La conexión de desarrollo es `DATABASE_URL` en `.env`.

El esquema está en `src/database/schema.prisma`. La migración inicial
`src/database/migrations/20261209182838_init` crea `Location`, `Trip`,
`TicketType`, `Purchase`, `PurchaseItem` y `Ticket`, los enums `Channel`
(`WEB`, `POS`) y `PurchaseStatus` (`PENDING`, `CONFIRMED`, `REJECTED`), el
máximo de boletos por compra con valor por defecto 10, el folio único de 8
caracteres y la unicidad de canal con clave de idempotencia. No incluye las
restricciones `CHECK` del plan.

`src/database/migrations/20261209185327_check_constraints` las añade a mano,
porque Prisma no las declara: origen distinto de destino,
`maxTicketsPerPurchase > 0`, `priceCents > 0`, `capacity > 0`,
`available >= 0`, `available <= capacity` y `quantity > 0`.

Con la base en marcha:

```bash
npm run db:migrate
```

**Verificado** (2026-12-09): en T8 el comando aplicó `20261209182838_init` y
salió con código 0. Las seis tablas quedaron en la base `tickets`. En T10
aplicó `20261209185327_check_constraints` y salió con código 0. Una ejecución
posterior respondió `Already in sync` y también salió con código 0.

La base `tickets_test` es solo para `npm test`. En un volumen nuevo la crea el
script de inicio. Si el volumen ya existía, Docker no vuelve a ejecutar ese
script: el arranque de Jest lo corre y después aplica las migraciones con
`prisma migrate deploy` sobre `DATABASE_URL_TEST`. Ese arranque no llama a
`db:seed` ni a `db:reset`. Las pruebas vacían `tickets_test` antes de cada
archivo e insertan sus propios datos; el seed de desarrollo no queda ahí.

**Verificado** (2026-12-09): al recrear el contenedor, sin borrar el volumen,
solo existía `tickets` y el script ya estaba montado en el contenedor. La
primera `npm test` imprimió `CREATE DATABASE` y aplicó `20261209182838_init`
en `tickets_test`. En T10 el arranque de Jest aplicó
`20261209185327_check_constraints` sobre `tickets_test`. La pasada siguiente
respondió `No pending migrations to apply`. `tickets` conservó sus tablas y
`_prisma_migrations`.

El catálogo de desarrollo está en `src/database/seed.ts`. Las fechas se
calculan al cargar, para que siempre haya viajes futuros. Solo inserta si
`Location`, `Trip`, `TicketType`, `Purchase`, `PurchaseItem` y `Ticket` están
vacías.

```bash
npm run db:seed
```

**Verificado** (2026-12-09): con `tickets` vacía, el comando salió con código
0 e imprimió `Seed cargado.`. Quedaron 3 lugares (Mérida y Campeche en
`America/Merida`, Cancún en `America/Cancun`), 47 viajes, 87 tipos de boleto,
5 compras confirmadas, 5 partidas y 40 boletos. Todos los viajes tienen
máximo 10. Una segunda ejecución salió con código 0 y no volvió a insertar.

`npm run db:reset` borra la base de `DATABASE_URL` (`tickets`), vuelve a
aplicar las migraciones y carga el seed con la hora de esa ejecución. No
borra `tickets_test` ni el volumen de Docker.

```bash
npm run db:reset
```

**Verificado** (2026-12-09): salió con código 0. Aplicó
`20261209182838_init` y `20261209185327_check_constraints`, y volvió a dejar
el mismo catálogo en `tickets`. `tickets_test` siguió existiendo con esas dos
migraciones.

| Script | Estado |
| --- | --- |
| `npm run db:migrate` | Verificado en T8 y T10 (2026-12-09) |
| `npm run db:seed` | Verificado en T11 (2026-12-09) |
| `npm run db:reset` | Verificado en T11 (2026-12-09). Destructivo para `tickets` |

No ejecutes `db:reset` para probar el arranque: borra los datos de la base de
desarrollo y los vuelve a sembrar.

## 7. Ejecución del proyecto

Con la base en marcha y `.env` creado:

```bash
npm run dev
```

- Cliente web: http://localhost:3000
- API: http://localhost:3001/api

**Verificado** (2026-12-09): el cliente respondió 200 con el título «Venta de
boletos» y `GET /api` respondió 200 `{"status":"ok"}`. Al cerrar T8, con la
base en marcha, el backend recompiló, inicializó `PrismaModule` y volvió a
responder 200 `{"status":"ok"}` en `GET /api`. PostgreSQL mostró una sesión
conectada a `tickets` en ese arranque.

El modo de evaluación `docker compose up --build` está previsto para T36. Hoy
ese comando solo levantaría la base, porque el compose no incluye backend ni
frontend.

## 8. Pruebas

```bash
npm test
npm run lint
npm run format:check
```

`npm test` necesita el contenedor `db` en marcha. Antes de cada archivo de
integración o concurrencia vacía las tablas de negocio de `tickets_test`.

**Verificado** (2026-12-09, al cerrar T12):

- `npm test` salió con código 0. El backend ejecutó 5 suites y 21 pruebas
  contra `tickets_test` (2 de humo, 7 de restricciones `CHECK`, 6 del seed,
  3 unitarias de errores y 3 de integración de errores). El frontend ejecutó
  1 suite y 5 pruebas, todas pasaron. `src/backend/test/concurrency` sigue
  sin pruebas.
- `npm run lint` y `npm run format:check` salieron con código 0.

`npm run test:e2e` está previsto para T39. Playwright está configurado en
`tests/e2e` y todavía no hay una prueba.

## 9. Solución de problemas

Si el puerto `5432` ya está ocupado por otro PostgreSQL, `docker compose up -d
db` no puede publicar la base. Es el riesgo registrado en DEC-022. En T1 el
puerto estaba libre.

## 10. Limitaciones conocidas

- La API de negocio todavía no está. `GET /api` responde `{"status":"ok"}`.
  Cualquier otra ruta, y un cuerpo que no pasa la validación, responden el
  cuerpo de error uniforme (T12).
- `docker compose up --build` y `test:e2e` no están verificados.
- `npm test` necesita el contenedor `db`, porque el arranque de Jest ejecuta
  el script de `tickets_test` con `docker compose exec`.

## 11. Documentación técnica (resumen)

El detalle aprobado está en
[`docs/engineering-decisions.md`](docs/engineering-decisions.md). Lo que sigue
está decidido. La estructura del modelo ya está en la migración inicial. T12
dejó el cuerpo de error uniforme y la validación global en el backend
(DEC-013, DEC-019). T17 implementó la pasarela simulada (DEC-018): `approve`
por defecto, `decline` y `fail`. El servicio de compra sigue sin implementar.

- **Modelo de datos.** Lugares, viajes, tipos de boleto, compras, partidas y
  boletos, con el cupo en un contador por tipo (DEC-017). T8 creó esas tablas,
  los enums de canal y estado, la unicidad del folio y de la clave por canal,
  y el máximo por compra con valor por defecto 10. T10 añadió los `CHECK` de
  origen, máximo por compra, precio, capacidad, cupo y cantidad. T11 carga
  ese catálogo con `npm run db:seed` solo si la base de negocio está vacía.
- **Decisiones de arquitectura y diseño.** Un backend, un frontend y una base.
  Los dos canales delegan en un solo servicio de compra. El cupo se aparta con
  una actualización condicional y la compra queda en un estado interno mientras
  se cobra (DEC-016, DEC-022).
- **Supuestos.** No hay autenticación. Quien conoce un folio puede consultar
  esa compra. El pago es simulado.
- **Casos límite.** Cupo insuficiente, pago rechazado, reintento con la misma
  clave y compras simultáneas por ambos canales. Los cubren tareas posteriores.
- **Riesgos técnicos.** El contador duplica un dato derivable; una compra
  interrumpida durante el cobro retiene lugares hasta el arranque; las zonas
  horarias se convierten en la base (DEC-016, DEC-020, DEC-009).
- **Consideraciones postergadas.** Autenticación del cajero, conciliación de
  cobros, límite de frecuencia, caducidad de las claves de idempotencia e
  internacionalización. Ver la sección 7 del documento de decisiones.
