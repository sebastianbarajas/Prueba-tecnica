# Venta de boletos de viaje

Servicio de venta de boletos con cupo limitado, por dos canales: un cliente web
y un punto de venta. El cobro externo se simula. Este README describe cómo
ejecutar el esqueleto del arranque (T1). El flujo de compra todavía no está
implementado.

## 1. Tecnologías

Versiones fijadas en T1:

- Node.js 24 y npm
- TypeScript 5.9.3
- NestJS 11.2.12 (API en el puerto 3001, prefijo `/api`)
- Next.js 16.5.1, React 19.3.1 y Tailwind CSS 4.3.5 (cliente en el puerto 3000)
- Prisma 6.19.3 y PostgreSQL 17.12
- Jest 30.5.2 y Playwright 1.65.2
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
| `DATABASE_URL` | Conexión de desarrollo | Sí, para migrar y para el backend cuando use la base |
| `DATABASE_URL_TEST` | Base de las pruebas de integración y concurrencia | La crea T9; todavía no se usa |
| `PORT` | Puerto del backend. Por defecto `3001` | No |
| `BACKEND_URL` | Origen del backend para el reenvío del frontend | La usan T32 y T36; todavía no se usa |
| `PAYMENT_SIMULATION_MODE` | `approve`, `decline` o `fail` | La usa el pago simulado; todavía no se usa |
| `PAYMENT_TIMEOUT_MS` | Tiempo límite del cobro, en milisegundos | La usa el pago simulado; todavía no se usa |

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

**Verificado** (2026-12-09): el contenedor quedó `healthy` y
`postgres --version` respondió `PostgreSQL 17.12`.

Para detenerlo: `docker compose stop db`. **Inspeccionado:** el servicio `db`
está en el compose; este comando de parada no se ejecutó en T1.

`docker compose down -v` borra el volumen. No hace falta en el arranque.

## 6. Base de datos

La conexión de desarrollo es `DATABASE_URL` en `.env`.

El esquema está en `src/database/schema.prisma` y todavía no tiene modelos.
`npx prisma validate --schema src/database/schema.prisma` resultó válido
(2026-12-09).

| Script | Estado |
| --- | --- |
| `npm run db:migrate` | Previsto. Lo verifica T8 |
| `npm run db:seed` | Previsto. Lo verifica T11. `src/database/seed.ts` aún no existe |
| `npm run db:reset` | Previsto. Lo verifica T11. Borra la base, aplica migraciones y vuelve a cargar el seed |

No ejecutes `db:reset` para probar el arranque: está pensado para borrar los
datos de desarrollo.

## 7. Ejecución del proyecto

Con la base en marcha y `.env` creado:

```bash
npm run dev
```

- Cliente web: http://localhost:3000
- API: http://localhost:3001/api

**Verificado** (2026-12-09): el cliente respondió 200 con el título «Venta de
boletos» y `GET /api` respondió 200 `{"status":"ok"}`.

El modo de evaluación `docker compose up --build` está previsto para T36. Hoy
ese comando solo levantaría la base, porque el compose no incluye backend ni
frontend.

## 8. Pruebas

```bash
npm test
npm run lint
npm run format:check
```

**Verificado** (2026-12-09):

- `npm test` no encontró pruebas y salió con código 0. Jest está configurado
  para unitarias en ambos paquetes y para integración y concurrencia en el
  backend. Todavía no hay archivos de prueba.
- `npm run lint` y `npm run format:check` salieron con código 0.

`npm run test:e2e` está previsto para T39. Playwright está configurado en
`tests/e2e` y todavía no hay una prueba.

## 9. Solución de problemas

Si el puerto `5432` ya está ocupado por otro PostgreSQL, `docker compose up -d
db` no puede publicar la base. Es el riesgo registrado en DEC-022. En T1 el
puerto estaba libre.

## 10. Limitaciones conocidas

- No hay modelos, migraciones ni seed.
- La API solo responde en `GET /api`.
- El cliente solo muestra el título. La búsqueda y la compra llegan en el
  prototipo.
- `db:migrate`, `db:seed`, `db:reset`, `docker compose up --build` y
  `test:e2e` no están verificados.

## 11. Documentación técnica (resumen)

El detalle aprobado está en
[`docs/engineering-decisions.md`](docs/engineering-decisions.md). Lo que sigue
está decidido y, salvo el esqueleto de T1, todavía no está implementado.

- **Modelo de datos.** Lugares, viajes, tipos de boleto, compras, partidas y
  boletos, con el cupo en un contador por tipo (DEC-017). El esquema Prisma aún
  no declara modelos.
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
