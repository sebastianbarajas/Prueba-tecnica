# Venta de boletos de viaje

Servicio de venta de boletos con cupo limitado, por dos canales: un cliente web
y un punto de venta. El cobro externo se simula. Este README describe cómo
ejecutar el proyecto en local. Las migraciones ya están en el repositorio.
La API de catálogo y de compra ya responde.

## 1. Tecnologías

Versiones fijadas en T1. T12 añadió class-validator y class-transformer.
T33 añadió React Testing Library.

- Node.js 24 y npm
- TypeScript 5.9.3
- NestJS 11.2.12 (API en el puerto 3001, prefijo `/api`)
- class-validator 0.15.1 y class-transformer 0.5.1 (validación de la API)
- Next.js 16.5.1, React 19.3.1 y Tailwind CSS 4.3.5 (cliente en el puerto 3000)
- Prisma 6.19.3 y PostgreSQL 17.12
- Jest 30.5.2, React Testing Library 16.3.3 (`@testing-library/dom`
  10.4.2), Supertest 7.3.2 y Playwright 1.65.2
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
| `BACKEND_URL` | Origen del backend. Next.js reenvía a ese origen `/api/origins`, `/api/destinations`, `/api/trips`, `/api/trips/:tripId`, `/api/web/purchases` y `/api/purchases/:folio`. No reenvía `/api/pos/*`. En `npm run dev` vale `http://localhost:3001`. En Docker se pasa al construir la imagen del frontend: el compose usa `http://backend:3001` | Sí, para el cliente web. Verificado en T32 (2026-12-09) con `http://localhost:3001`. Verificado en T36 (2026-12-09) con `http://backend:3001`: `GET /api/origins` en el puerto 3000 devolvió Campeche, Cancún y Mérida, y `POST /api/pos/purchases` respondió 404 de Next.js |
| `PAYMENT_SIMULATION_MODE` | `approve`, `decline` o `fail` | Desde T17 la lee `SimulatedPaymentGateway` al cobrar; sin valor, aprueba. `decline` devuelve `DECLINED` y `fail` lanza un error; `PurchasesService` registra esa compra como `REJECTED` |
| `PAYMENT_TIMEOUT_MS` | Tiempo límite del cobro, en milisegundos. Por defecto 5000 | No. Desde T25 la lee `PurchasesService` al cobrar. Si el proveedor no responde a tiempo, la compra queda `REJECTED` y se devuelven los lugares |

`npm run dev` lee `.env` con `node --env-file`. Sin ese archivo el comando no
arranca.

## 5. Servicios locales

`docker-compose.yml` define tres servicios: `db`, `backend` y `frontend`.

Desarrollo (solo la base, con recarga en caliente en el host):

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
`postgres --version` respondió `PostgreSQL 17.12`. En T36 seguía healthy al
levantar el stack completo.

Evaluación (base, API y cliente):

```bash
docker compose up --build
```

- `db`: PostgreSQL 17.12 en el puerto `5432`
- `backend`: imagen propia. Publica solo `127.0.0.1:3001`. Al arrancar aplica
  las migraciones, carga el seed si las tablas de negocio están vacías y
  luego arranca Nest, que barre las compras *PENDING* antes de escuchar.
  `DATABASE_URL` apunta a `db:5432/tickets`. `PAYMENT_SIMULATION_MODE` queda
  en `approve` y `PAYMENT_TIMEOUT_MS` en `5000`
- `frontend`: imagen propia en el puerto `3000`. Se construye con
  `BACKEND_URL=http://backend:3001`
- El comando queda en primer plano. No usa el `.env` del host

**Verificado** (T36, 2026-12-09): la segunda ejecución construyó ambas
imágenes (Node v24.24.0) y dejó `db` y `backend` healthy y el frontend en
marcha. Sigue en primer plano, sin código de salida. Con el volumen ya
sembrado imprimió `No pending migrations to apply.` y «La base ya tiene
datos; no se volvió a cargar el seed.». La primera ejecución salió con
código 1, antes de excluir las pruebas del `tsconfig` de Next.js. No se
probó con un volumen vacío.

`docker compose up -d db` y `docker compose up --build` no pueden publicar a
la vez los puertos `3000` y `3001` si `npm run dev` también está en marcha.

Para detener solo la base: `docker compose stop db`. **Inspeccionado:** el
servicio `db` está en el compose; este comando de parada no se ejecutó en T1
ni en T36.

`docker compose down -v` borra el volumen. No hace falta en el arranque y no
se ejecutó.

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

El modo de evaluación es `docker compose up --build` (sección 5). No lo
ejecutes mientras `npm run dev` tenga ocupados los puertos `3000` y `3001`.

**Verificado** (T36, 2026-12-09): con el stack de Compose, `http://localhost:3000`
mostró «Buscar viajes» y los orígenes Campeche, Cancún y Mérida. Buscar
Mérida → Cancún el 2026-12-10 listó cinco viajes del seed, con precios en MXN
y el de las 16:00 como «Agotado».

## 8. Pruebas

```bash
npm test
npm run test:e2e
npm run lint
npm run format:check
```

`npm test` necesita el contenedor `db` en marcha. Ejecuta las unitarias del
backend y del frontend, y la integración y la concurrencia del backend
(`src/backend/test/unit`, `src/backend/test/integration`,
`src/backend/test/concurrency` y `src/frontend/test/unit`). Antes de cada
archivo de integración o concurrencia vacía las tablas de negocio de
`tickets_test`.

**Verificado** (T38, 2026-12-09): `npm test` salió con código 0. El backend
ejecutó 24 suites y 90 pruebas contra `tickets_test`. El frontend ejecutó 5
suites y 17 pruebas. `npm run lint` y `npm run format:check` salieron con
código 0. Esos dos ya estaban verificados en `AGENTS.md` desde T1.

`npm run test:e2e` ejecuta la única prueba Playwright de
`tests/e2e/main-flow.spec.ts` contra la app en `http://localhost:3000`.
No levanta servidores: hace falta el stack de la sección 5, con el pago en
`approve` (es el valor de Compose). Usa Chromium, el navegador por defecto
de Playwright 1.65.2. El paquete ya está en las dependencias. Si falta el
binario de esa versión, `npx playwright install --only-shell chromium` lo
instala.

**Verificado** (T39, 2026-12-09): contra el stack de Compose,
`npm run test:e2e` salió con código 0 (1 prueba pasada, 5.3s). El binario
que faltaba se instaló con `npx playwright install --only-shell chromium`
(Chrome Headless Shell 159.0.8154.6).

## 9. Solución de problemas

Si el puerto `5432` ya está ocupado por otro PostgreSQL, `docker compose up -d
db` no puede publicar la base. Es el riesgo registrado en DEC-022. En T1 el
puerto estaba libre.

Si `npm run dev` sigue en marcha, `docker compose up --build` no puede
publicar `3000` ni `3001`. En T36 hubo que detener ese proceso antes de
levantar el stack.

## 10. Limitaciones conocidas

- `npm run dev` y el stack completo no comparten los puertos `3000` y `3001`.
- `npm test` necesita el contenedor `db`, porque el arranque de Jest ejecuta
  el script de `tickets_test` con `docker compose exec`.
- El arranque de Docker se comprobó con el volumen `tickets-db` ya sembrado.
  No se borró para simular un clon vacío.

## 11. Documentación técnica (resumen)

El detalle está en
[`docs/engineering-decisions.md`](docs/engineering-decisions.md). Lo que sigue
es lo que el código hace hoy. La prueba de extremo a extremo del flujo
principal está en `tests/e2e` y se ejecuta con `npm run test:e2e`
(verificado en T39).

- **Modelo de datos.** Lugares, viajes, tipos de boleto, compras, partidas y
  boletos. El cupo es el contador `available` de cada tipo (DEC-017). La
  migración inicial crea esas tablas, los canales `WEB` y `POS`, los estados
  `PENDING`, `CONFIRMED` y `REJECTED`, el folio único de 8 caracteres, la
  unicidad de canal con clave de idempotencia y el máximo por compra con
  valor por defecto 10. La migración de `CHECK` impide origen igual a
  destino, máximo, precio, capacidad o cantidad en cero, y un disponible
  negativo o mayor que la capacidad. `npm run db:seed` carga el catálogo solo
  si esas tablas están vacías. Los boletos se crean al confirmar; la base no
  impone esa regla por sí sola.
- **Decisiones de arquitectura y diseño.** Un backend NestJS, un cliente
  Next.js y PostgreSQL (DEC-001, DEC-022). El cliente solo habla con la API:
  reenvía las rutas públicas y no reenvía `/api/pos/*`. Cada canal tiene su
  controlador y ambos llaman al mismo servicio de compra; el canal lo fija la
  ruta (DEC-003). Antes de cobrar, una actualización condicional descuenta el
  cupo de cada tipo y la compra queda `PENDING`. Fuera de esa transacción se
  cobra, con tiempo límite. Si el pago se aprueba, la compra pasa a
  `CONFIRMED` y se emiten los boletos; si se rechaza o el proveedor falla, queda
  `REJECTED` y se devuelven los lugares (DEC-016, DEC-018). Al arrancar, el
  backend libera las compras `PENDING` abandonadas. La entrada se valida en
  el borde y los errores salen con un código estable y un mensaje en español,
  sin traza (DEC-013).
- **Supuestos.** Los viajes salen del seed; no hay pantalla para darlos de
  alta. Los precios están en MXN y son mayores que cero. Se vende hasta la
  hora exacta de salida. Cada origen tiene zona horaria, y la búsqueda usa el
  día local de ese origen (DEC-009). No hay autenticación: el canal registrado
  no es confiable y quien conoce un folio puede consultar esa compra
  (DEC-003, DEC-008). El modo de pago simulado es global (`approve`,
  `decline` o `fail`); cambiarlo exige reiniciar el backend. La interfaz
  envía un token de pago fijo y no lo captura (DEC-018).
- **Casos límite.** Si no alcanza el cupo, tampoco en uno de los tipos de una
  compra mixta, se rechaza la compra completa: no hay cobro ni registro. Dos
  compras a la vez por el último lugar, una por cada canal, no superan la
  capacidad: solo una confirma. La misma clave de idempotencia, con los
  mismos datos, devuelve la compra original. La misma clave con otros datos,
  o un reintento mientras el cobro sigue, responde conflicto. Un pago
  rechazado o que no responde a tiempo deja la compra `REJECTED`, sin boletos,
  y libera los lugares. Consultar ese folio muestra el rechazo. Un viaje ya
  salido se rechaza en la API. Una búsqueda
  sin coincidencias, con un lugar inexistente o con una fecha pasada responde
  lista vacía. La compra vuelve a leer el cupo vigente; si falla, la interfaz
  explica el error en español. Si el pago fue rechazado, muestra que no hubo
  cobro, deja el folio solo como referencia y permite reintentar sin volver a
  capturar los datos.
- **Riesgos técnicos.** El contador duplica un dato que podría calcularse con
  los boletos (DEC-016). El barrido del arranque libera compras `PENDING`; con
  el simulador no queda un cobro aprobado a medias, y se asume una sola
  instancia del backend (DEC-016, DEC-020). Las horas se interpretan en la
  zona del origen dentro de la base (DEC-009). El catálogo de códigos de error
  está repetido en la API y en el cliente (DEC-013). En Docker, `BACKEND_URL`
  queda fijado al construir la imagen del frontend (DEC-022). Sin
  autenticación, el folio es la única protección de la consulta (DEC-008).
  Para ver rechazo o falla de pago hay que reiniciar el backend con otro modo
  (DEC-018).
- **Consideraciones postergadas.** Autenticación del cajero, conciliación de
  cobros ambiguos, límite de frecuencia en la consulta por folio, caducidad
  de las claves de idempotencia e internacionalización. El detalle está en la
  sección 7 de las decisiones de ingeniería. Esta entrega tampoco incluye
  interfaz de punto de venta, cancelaciones, reembolsos, asientos numerados ni
  un proveedor de pago real.
