# Tareas 001 — Venta de boletos de viaje con cupo limitado

> Estado: **Aprobado** (2026-12-09).
> Fuentes: `specs/001-venta-boletos/plan.md` (aprobado),
> `specs/001-venta-boletos/spec.md` (RF-1 a RF-70), `docs/constitution.md`.

## Convenciones

- Cada tarea dura idealmente menos de 30 minutos y se ejecuta sola, en orden
  (las dependencias se indican en `Depende de`).
- **Prioridad:** `Obligatorio` (núcleo funcional o entregable del enunciado),
  `Importante` (robustez), `Deseable` (si queda tiempo). Todos los RF de la
  spec son `[Obligatorio]`; la prioridad de la tarea indica su peso en la
  entrega.
- **Verificación:** `Unitaria`, `Integración`, `API`, `Concurrencia`, `E2E`,
  `Manual` o `Comando`. Las pruebas se nombran con su RF
  (p. ej. `RF-24: rechaza la compra si no hay cupo suficiente`).
- Al cerrar una tarea: suite completa, lint y formato en verde; evidencia
  bajo la tarea y en `validation.md` (formato de `tdd-implementation`).
- Cuando una prueba se escribe sobre un comportamiento que ya existe
  (concurrencia sobre el apartado ya implementado, pruebas de frontend sobre
  pantallas del prototipo y la E2E), el rojo se demuestra con una rotura
  deliberada (DEC-023):
  1. Se rompe el **código de producción**, nunca la prueba: se introduce el
     defecto que la prueba dice cubrir.
  2. La prueba debe fallar por la aserción de su RF, no por un error de
     compilación o de configuración.
  3. Se restaura el código y la suite vuelve a verde.
  4. La evidencia registra qué se rompió, el mensaje del fallo y la
     restauración. La rotura no se versiona.

  En el resto de las tareas, el rojo sale de escribir la prueba antes del
  código.

## Núcleo funcional mínimo

Flujo principal de extremo a extremo (buscar → comprar → folio → consultar)
más la integridad del cupo bajo concurrencia por ambos canales (RNF-1,
RNF-2) y la idempotencia de la compra. Es lo que cubren las tareas
`Obligatorio`. Las `Importante` (barrido de *PENDING*, reintento por colisión
de folio, colección del cajero) refuerzan casos límite sin cambiar el flujo.

## Fase 0 — Arranque

- [x] **T1 — Arranque del proyecto**
  - RF: — (habilita todos)
  - Prioridad: Obligatorio
  - Depende de: —
  - Alcance: npm workspaces (`src/backend`, `src/frontend`),
    `tsconfig.base.json` en modo `strict`; esqueleto NestJS 11 (`:3001`, prefijo
    `/api`) y Next.js con React 19 y Tailwind CSS 4 (`:3000`); Prisma
    instalado con el esquema en `src/database/schema.prisma` (sin modelos);
    `docker-compose.yml` con el servicio `db` (PostgreSQL 17); ESLint
    (`typescript-eslint`) y Prettier; Jest en ambos paquetes (unit en los dos;
    integración y concurrencia en backend) y Playwright en la raíz, sin
    pruebas todavía; `.env.example` con las variables del plan (§9); scripts
    raíz `dev`, `test`, `test:e2e`, `lint`, `format:check`, `db:migrate`,
    `db:seed`, `db:reset`. Versiones exactas fijadas en `package.json`.
  - Verificación: Comando.
  - Hecho cuando: `npm install`, `docker compose up -d db`, `npm run dev`
    (responde `:3000` y `:3001/api`), `npm test` (sin pruebas, sale con
    código 0), `npm run lint` y `npm run format:check` se ejecutan con éxito,
    y la sección "Comandos" de `AGENTS.md` lista esos comandos como
    verificados; `db:migrate`, `db:seed`, `db:reset`, `docker compose up
    --build` y `test:e2e` quedan marcados como previstos indicando la tarea que
    los verifica (T8, T11, T36, T39).
  - Pruebas: verificación por comando (sin RF).
  - Rojo: no aplica (arranque, sin pruebas).
  - Verde: `npm install` correcto; `docker compose up -d db` healthy
    (PostgreSQL 17.12); `npm run dev` responde 200 en `:3000` y
    `:3001/api` (`{"status":"ok"}`); `npm test` sin pruebas, código 0;
    `npm run lint` y `npm run format:check` correctos · 2026-12-09

## Fase 1 — Prototipo (mocks detrás de `lib/api`)

Las ejecuta `ui-prototyping`, después de aprobar el mapa de pantallas. Sin
llamadas a la API: los componentes solo usan `lib/api`, cuyas funciones
asíncronas reflejan los contratos del plan (§4).

- [x] **T2 — Base del prototipo: tipos, mocks y módulo de acceso a datos**
  - RF: RF-42 (catálogo de mensajes), RNF-3
  - Prioridad: Obligatorio
  - Depende de: T1
  - Alcance: tipos `TripSummary`, `TripDetail`, `PurchaseRequest`, `Purchase`
    y cuerpo de error según el plan (§4.1); fixtures mock coherentes con el
    seed (§3.1), separados de la UI; `lib/api` con `getOrigins`,
    `getDestinations`, `searchTrips`, `getTrip`, `createWebPurchase`,
    `getPurchase` sobre los mocks; `lib/texts.ts` con textos y traducción de
    códigos de error; `lib/payment-token.ts` (`tok_simulated`); layout con
    navegación a búsqueda y consulta por folio.
  - Verificación: Comando.
  - Hecho cuando: el build y el lint del frontend pasan, y ningún componente
    importa los mocks directamente (búsqueda de importaciones en `src/frontend/app`
    sin resultados).
  - Pruebas: `RF-42: muestra cupo insuficiente en español`, `RF-42: muestra viaje ya salido en español`, `RF-42: muestra datos inválidos en español`, `RNF-3: la navegación está en español`, `RNF-3: un código desconocido se explica en español`
  - Rojo: 1 suite fallida, 0 pruebas ejecutadas (`Cannot find module '../../lib/texts'`), esperado · Verde: `npm test` código 0 (backend sin pruebas, código 0; frontend 5/5). `npm run build -w frontend` correcto, `npm run lint` y `npm run format:check` correctos; búsqueda de importaciones de `mocks` en `src/frontend/app` sin resultados · 2026-12-09

- [x] **T3 — Prototipo: página de búsqueda y resultados**
  - RF: RF-37, RF-50, RF-68, RF-4, RF-5, RF-40, RF-49
  - Prioridad: Obligatorio
  - Depende de: T2
  - Alcance: `app/page.tsx` con origen (lista), destino dependiente del
    origen, fecha con mínimo hoy, botón buscar con estado de carga y
    deshabilitado; resultados con hora local, tipos, precio, disponibles y
    marca de agotado; estado vacío.
  - Verificación: Manual.
  - Hecho cuando: en el navegador, al elegir un origen solo aparecen sus
    destinos; no se puede elegir una fecha anterior a hoy; la búsqueda
    muestra carga y luego resultados con tipos, precio y disponibles; un
    viaje agotado aparece marcado y una búsqueda sin coincidencias muestra el
    estado vacío.
  - Pruebas: verificación manual en `http://localhost:3000` (sin prueba
    automática; T33 asigna las unitarias de esta pantalla).
  - Rojo: no aplica (prototipo, verificación Manual).
  - Verde: en el navegador (1920×1080), Mérida ofrece solo Campeche y Cancún,
    Cancún solo Mérida y Campeche solo Cancún y Mérida; el destino permanece
    deshabilitado hasta elegir origen. Con `min` 2026-12-09, la fecha
    2026-12-08 queda inválida, el botón sigue deshabilitado y se muestra
    «No puedes elegir una fecha anterior a hoy.» Mérida → Cancún el
    2026-12-09 muestra «Buscando viajes…» con el botón deshabilitado y luego
    «No hay viajes para ese origen, destino y fecha.» La misma ruta el
    2026-12-10 muestra la carga y cinco resultados con hora local (08:30,
    11:00, 14:00, 16:00 y 23:30), General a $650.00 y Preferente a $950.00 y
    sus disponibles; solo el de las 16:00 dice «Agotado». `/purchases` sigue
    en «Consulta por folio». Sin llamadas a `/api` ni errores de página.
    `npm test` código 0 (backend sin pruebas, código 0; frontend 5/5).
    `npm run lint` y `npm run format:check` correctos · 2026-12-09

- [x] **T4 — Prototipo: página de compra (cantidades, contacto, pasajeros, total)**
  - RF: RF-38, RF-39, RF-61, RF-40
  - Prioridad: Obligatorio
  - Depende de: T3
  - Alcance: `app/trips/[tripId]/page.tsx` con cantidad por tipo (tope del
    máximo por compra y de los disponibles), contacto, un campo de nombre por
    pasajero según las cantidades, desglose precio × cantidad y total, envío
    con estado de carga y botón deshabilitado.
  - Verificación: Manual.
  - Hecho cuando: desde un resultado se abre la compra; no se pueden sumar
    más boletos que el máximo del viaje; los campos de pasajero aparecen y
    desaparecen con las cantidades; el desglose y el total se actualizan; al
    enviar, el botón queda deshabilitado mientras carga.
  - Pruebas: verificación manual en `http://localhost:3000` (sin prueba
    automática; T34 asigna las unitarias de esta pantalla).
  - Rojo: no aplica (prototipo, verificación Manual).
  - Verde: en el navegador (1920×1080), desde Mérida → Cancún el 2026-12-10
    el enlace «Comprar» de las 08:30 abre la compra. Pedir 11 generales deja
    la cantidad en 10, deshabilita ambos «+» y muestra «No puedes sumar más
    boletos que el máximo de esta compra.» Al bajar a 2 generales y 1
    preferente aparecen tres pasajeros; al quitar el preferente y un general
    desaparecen esos campos. El desglose muestra «General: $650.00 × 2 =
    $1,300.00» y «Preferente: $950.00 × 1 = $950.00», total $2,250.00; con
    1 general queda «General: $650.00 × 1 = $650.00», total $650.00. Con
    contacto, correo y pasajero completos, enviar muestra «Enviando la
    compra…» y deshabilita el botón y el formulario; al terminar sigue en la
    misma página, sin folio ni error. En el de las 11:00 (2 generales y 1
    preferente) pedir 5 y 3 deja 2 y 1, con «No hay más lugares disponibles
    de este tipo.» El de las 16:00 dice «Agotado», cantidades en 0 y «+»
    deshabilitado. Un viaje inexistente muestra «No se encontró el viaje.»
    `/purchases` sigue en «Consulta por folio». Sin llamadas a `/api`.
    `npm test` código 0 (backend sin pruebas, código 0; frontend 5/5).
    `npm run lint` y `npm run format:check` correctos · 2026-12-09

- [x] **T5 — Prototipo: resultado de la compra (confirmada, rechazada, error)**
  - RF: RF-41, RF-55, RF-69, RF-42
  - Prioridad: Obligatorio
  - Depende de: T4
  - Alcance: `app/purchases/[folio]/page.tsx` para la compra confirmada
    (folio y boletos); en la página de compra, pantalla de pago rechazado
    (mensaje principal sin cobro ni boletos, folio en segundo plano, botón
    "intentar de nuevo" que conserva los datos) y mensaje en español para
    errores sin registro (cupo insuficiente, viaje ya salido, datos
    inválidos). El mock permite provocar cada resultado.
  - Verificación: Manual.
  - Hecho cuando: en el navegador se recorren los cuatro resultados (confirmada,
    rechazada con reintento que conserva los datos, cupo insuficiente, viaje
    salido) y cada uno muestra el contenido indicado.
  - Pruebas: verificación manual en `http://localhost:3000` (sin prueba
    automática; T35 asigna las unitarias de rechazo y errores, T32 la clave
    nueva y T39 la E2E del folio).
  - Rojo: no aplica (prototipo, verificación Manual).
  - Verde: en el navegador (1920×1080), Mérida → Cancún el 2026-12-10, viaje
    de las 08:30. Con 1 general, pasajero «Ana López», contacto «Ana López»
    y ana@example.com, el resultado de demostración «Confirmada» muestra
    «Enviando la compra…» con el botón deshabilitado y abre
    `/purchases/AHN6PKEY` con «Folio: AHN6PKEY» y el boleto
    «General · ANA LÓPEZ». Con «Pago rechazado», pasajero y contacto
    «Luis Pérez» y luis@example.com, permanece en la compra: «El pago fue
    rechazado», «No se realizó ningún cobro y no se emitieron boletos.»,
    folio de soporte ECFE59NB y sin boletos. «Intentar de nuevo» restaura
    1 general, «Luis Pérez», luis@example.com y total $650.00. «Cupo
    insuficiente» muestra «No hay cupo suficiente.»; «Viaje ya salido»
    muestra «El viaje ya salió.»; «Datos inválidos» muestra «Los datos son
    inválidos.» Esos tres permanecen en la compra, sin folio. `/purchases`
    sigue en «Consulta por folio» y la búsqueda sigue ofreciendo orígenes.
    Sin llamadas a `/api`. Recargar el folio pierde la compra de la sesión
    (el mock vive en memoria) y muestra «No se encontró la compra.»
    `npm test` código 0 (backend sin pruebas, código 0; frontend 5/5).
    `npm run lint` y `npm run format:check` correctos · 2026-12-09

- [x] **T6 — Prototipo: consulta por folio**
  - RF: RF-43, RF-32, RF-33, RF-34, RF-40
  - Prioridad: Obligatorio
  - Depende de: T5
  - Alcance: `app/purchases/page.tsx` con formulario de folio que lleva a
    `app/purchases/[folio]/page.tsx`; vista de compra confirmada (con
    boletos), rechazada (sin boletos) y no encontrada; estado de carga.
  - Verificación: Manual.
  - Hecho cuando: consultar un folio mock confirmado muestra estado, viaje,
    contacto con correo enmascarado, total, canal y boletos; uno rechazado no
    muestra boletos; uno inexistente muestra "no encontrado".
  - Pruebas: verificación manual en `http://localhost:3000` (sin prueba
    automática; T29 asigna la integración de la consulta y T39 la E2E).
  - Rojo: no aplica (prototipo, verificación Manual).
  - Verde: en el navegador (1920×1080), `/purchases` muestra el formulario.
    Con el folio vacío o solo espacios, «Consultar» permanece deshabilitado.
    Con K7XM4QPA el botón pasa a «Consultando la compra…» y queda
    deshabilitado, igual que el campo; abre `/purchases/K7XM4QPA` con estado
    Confirmada, viaje Mérida → Cancún, salida 10 dic 2026, 16:00, contacto
    PASAJERO DE EJEMPLO, correo p***@example.com, total $1,300.00, canal Web
    y boletos «General · GENERAL 1» y «General · GENERAL 2» con identificador.
    B7NP4QRS muestra «Cargando la compra…» y luego estado Rechazada, contacto
    LUIS PÉREZ, correo l***@example.com, total $650.00, canal Web y sin
    boletos. ZZZZZZZZ muestra «No se encontró la compra.». La búsqueda sigue
    ofreciendo orígenes y la compra de las 08:30 sigue enviando y abriendo el
    folio con el boleto «General · ANA LÓPEZ». Sin llamadas a `/api`.
    `npm test` código 0 (backend sin pruebas, código 0; frontend 5/5).
    `npm run lint` y `npm run format:check` correctos · 2026-12-09

- [x] **T7 — Prototipo: recorrido completo y revisión**
  - RF: RF-37 a RF-43, RF-50, RF-55, RF-61, RF-68, RF-69
  - Prioridad: Obligatorio
  - Depende de: T6
  - Alcance: lista de comprobación de `ui-prototyping` (§13): recorrido de
    principio a fin, teclado, un viewport móvil y uno de escritorio, sin
    llamadas de red, sin errores en consola; hallazgos para Clarificación.
  - Verificación: Manual y Comando.
  - Hecho cuando: el build del frontend pasa, la lista de comprobación queda
    registrada con su resultado y los hallazgos (si los hay) se entregan al
    desarrollador antes de continuar.
  - Pruebas: verificación manual en `http://localhost:3000` (escritorio
    1280×800 y móvil 390×844) y comando `npm run build -w frontend`. Sin
    prueba automática nueva (T32, T33, T34, T35 y T39 siguen pendientes).
  - Rojo: no aplica (prototipo, verificación Manual y Comando).
  - Verde: `npm run build -w frontend` correcto (Next.js 16.5.1, TypeScript
    y 4 páginas estáticas). `npm test` código 0 (backend sin pruebas, código
    0; frontend 5/5). `npm run lint` y `npm run format:check` correctos.
    Recorrido en el navegador, 2026-12-09: Mérida → Cancún el 2026-12-10
    muestra cinco viajes (08:30, 11:00, 14:00, 16:00 «Agotado», 23:30). La
    compra de las 08:30 con 2 generales y 1 preferente muestra desglose
    $2,250.00, «Enviando la compra…» con el formulario deshabilitado y abre
    `/purchases/SDWDU8R5` con folio, boletos «General · ANA LÓPEZ»,
    «General · LUIS PÉREZ» y «Preferente · MARÍA RUIZ», contacto enmascarado
    y total $2,250.00. Consultar `sdwdu8r5` vuelve a esa compra. K7XM4QPA
    muestra la confirmada de ejemplo; B7NP4QRS, la rechazada sin boletos;
    ZZZZZZZZ, «No se encontró la compra.». El rechazo permanece en la compra
    («El pago fue rechazado», sin cobro ni boletos, folio CZ2VSVVA) e
    «Intentar de nuevo» conserva 1 general, «Luis Pérez», luis@example.com y
    $650.00. Cupo, viaje salido y datos inválidos muestran el mensaje en
    español y no abren folio. Pedir 11 generales deja 10. Fecha 2026-12-08
    inválida y botón deshabilitado; el 2026-12-09, estado vacío. «Buscar
    viajes» reinicia el formulario. El de las 16:00 dice «Agotado» y
    deshabilita «+». Sin llamadas a `/api` ni a otro host; el log de
    desarrollo no muestra errores de la aplicación. Móvil 390×844: la misma
    búsqueda y la compra caben sin desborde horizontal.
  - Lista de comprobación (§13), 2026-12-09:
    - Cobertura: rutas `/`, `/trips/[tripId]`, `/purchases` y
      `/purchases/[folio]` recorridas y trazadas a sus RF. Los datos de
      SDWDU8R5 se mantienen de la compra a la consulta. Se puede iniciar,
      completar y reiniciar. Hay vacío, éxito, rechazo, errores y no
      encontrado. El canal POS no tiene pantalla en el prototipo (la API lo
      cubre a partir de T17); el detalle web muestra canal Web.
    - Integridad: los mocks solo los importa `lib/api.ts`. Los avisos dicen
      que no hay reserva ni cobro. No hay base de datos ni pago real. Las
      únicas peticiones observadas van a `localhost:3000` (documento, assets
      y RSC de Next con `?_rsc=`); ninguna a `:3001/api` ni a un host
      externo. `console.error` no registró nada mientras el gancho estuvo
      activo.
    - Calidad: build, lint, formato y suite en verde. Formularios con
      etiqueta; la fecha anterior y el folio en blanco dejan el botón
      deshabilitado. Con «Buscar viajes» enfocado, Enter volvió a `/`. Tab
      y ArrowDown de la herramienta no movieron el foco ni el `<select>`, y
      Enter sobre «+» no sumó un boleto: los controles son nativos, con
      nombre accesible y `focus-visible:outline`, pero el teclado completo
      no quedó demostrado por la herramienta. Viewports 1280×800 y 390×844
      sin desborde (`scrollWidth` igual a `clientWidth`).
  - Hallazgos para Clarificación: ninguno. La clave de idempotencia nueva de
    RF-69 no es visible; sigue en T32. Recargar pierde la compra de la
    sesión (el mock vive en memoria), igual que en T5.

## Fase 2 — Base de datos

- [x] **T8 — Esquema Prisma y migración inicial**
  - RF: RF-8, RF-10, RF-13, RF-17, RF-67 (estructura)
  - Prioridad: Obligatorio
  - Depende de: T1
  - Alcance: modelos `Location`, `Trip`, `TicketType`, `Purchase`,
    `PurchaseItem`, `Ticket` y enums `Channel`, `PurchaseStatus` según el
    plan (§3): uuid, `maxTicketsPerPurchase` por defecto 10, `folio` único,
    único (`channel`, `idempotencyKey`), índices; `PrismaService` en el
    módulo `prisma`.
  - Verificación: Comando.
  - Hecho cuando: `npm run db:migrate` crea las tablas en la base de
    desarrollo, el backend arranca conectado y `AGENTS.md` marca
    `db:migrate` como verificado.
  - Pruebas: verificación por comando (sin prueba automática). Los `CHECK`
    quedan en T10, el seed en T11, el máximo en el detalle en T16, el
    generador de folio en T18, el reintento por colisión en T26, el canal
    fijado por la ruta en T22 y la misma clave en los dos canales en T27.
  - Rojo: no aplica (esquema y arranque, verificación Comando).
  - Verde: antes de migrar, `public` no tenía tablas. El archivo
    `20261209182838_init` se generó con
    `npx prisma migrate dev --name init --create-only --schema src/database/schema.prisma`
    (código 0; Prisma pide un nombre solo al crear la migración, y el script
    no lo incluye). En ese momento `public` tenía 1 tabla, sin consultar su
    nombre. `npm run db:migrate` (código 0) aplicó `20261209182838_init` y
    dejó `Location`, `Trip`, `TicketType`, `Purchase`, `PurchaseItem`,
    `Ticket` y `_prisma_migrations`. En vivo: `maxTicketsPerPurchase`
    default 10; `folio` `character(8)`; enums `{WEB,POS}` y
    `{PENDING,CONFIRMED,REJECTED}`; índices únicos de `Location.name`,
    (`tripId`, `name`), `folio` y (`channel`, `idempotencyKey`); índices de
    (`originId`, `destinationId`, `departureAt`), (`status`, `createdAt`) y
    `purchaseId`; claves foráneas `ON DELETE RESTRICT`. No hay restricciones
    `CHECK`. Una segunda `npm run db:migrate` respondió `Already in sync` y
    salió con código 0. El backend en marcha recompiló, cargó `PrismaModule`
    y logueó `Nest application successfully started` (12:29:20). `GET /api`
    respondió 200 `{"status":"ok"}`. PostgreSQL tenía una sesión `idle` de
    `tickets` con `backend_start` 2026-12-09 18:29:20 UTC. `npm test` código
    0 (backend sin pruebas, código 0; frontend 5/5). `npm run lint` y
    `npm run format:check` código 0. No se ejecutaron seed ni reset.
    `AGENTS.md` marca `db:migrate` como verificado · 2026-12-09

- [x] **T9 — Entorno de pruebas de integración**
  - RF: — (habilita las pruebas de integración y concurrencia)
  - Prioridad: Obligatorio
  - Depende de: T8
  - Alcance: `src/database/init/create-test-db.sql` (base `tickets_test`);
    configuración de Jest de integración y concurrencia con `DATABASE_URL_TEST`;
    aplicación de migraciones y limpieza de datos antes de cada archivo;
    fábrica de la aplicación NestJS para Supertest con proveedor de pago
    sustituible.
  - Verificación: Comando.
  - Hecho cuando: con `docker compose up -d db`, `npm test` ejecuta una
    prueba de humo de integración (la aplicación responde contra
    `tickets_test`) y pasa.
  - Pruebas: `la aplicación responde contra tickets_test`, `la fábrica
    sustituye el proveedor de pago` (humo de integración; sin RF). Los
    `CHECK` siguen en T10 y el seed en T11. El simulador de pago sigue en
    T17: aquí solo está el token que la fábrica sustituye.
  - Rojo: `npm test -w backend -- --selectProjects integration --runInBand`
    salió con código 1. Jest reportó `Cannot find module
    '../../src/payments/payment-gateway'` en `harness.spec.ts`. 1 suite
    fallida, 0 pruebas.
  - Verde: `docker compose up -d db` dejó `venta-boletos-db-1` en marcha. Con
    el volumen ya existente, antes de la suite solo estaba la base `tickets`.
    `npm test` salió con código 0. La primera pasada imprimió `CREATE
    DATABASE` y aplicó `20261209182838_init` sobre `tickets_test`. La pasada
    de cierre respondió `No pending migrations to apply`. Backend: 1 suite,
    2/2. Frontend: 1 suite, 5/5. Una fila insertada en `Location` de
    `tickets_test` quedó en 0 al terminar. La base `tickets` conservó
    `Location`, `Trip`, `TicketType`, `Purchase`, `PurchaseItem`, `Ticket` y
    `_prisma_migrations`. `npm run lint` y `npm run format:check` salieron
    con código 0. No se ejecutaron seed ni reset, ni se añadió una migración
    de `CHECK` · 2026-12-09

- [x] **T10 — Restricciones `CHECK` (migración SQL manual)**
  - RF: RF-8, RF-27, RNF-1
  - Prioridad: Obligatorio
  - Depende de: T9
  - Alcance: migración SQL con `originId <> destinationId`,
    `maxTicketsPerPurchase > 0`, `priceCents > 0`, `capacity > 0`,
    `available >= 0`, `available <= capacity`, `quantity > 0`.
  - Verificación: Integración — `RF-27: la base rechaza available negativo`,
    `available mayor que capacity`, precio cero, viaje con origen igual a
    destino.
  - Hecho cuando: las pruebas fallan antes de la migración, pasan después y
    la suite completa está en verde.
  - Pruebas: `RF-27: la base rechaza available negativo`, `RF-27: la base
    rechaza available mayor que capacity`, `RF-8: la base rechaza precio
    cero`, `RF-8: la base rechaza capacidad cero`, `la base rechaza un viaje
    con origen igual a destino`, `la base rechaza maxTicketsPerPurchase en
    cero`, `la base rechaza una partida con cantidad cero`. La concurrencia
    de RF-27 y RNF-1 sigue en T31; el seed, en T11.
  - Rojo: `npm test -w backend -- --selectProjects integration --runInBand
    --testPathPatterns check-constraints` salió con código 1. 1 suite, 7
    pruebas fallidas y 0 en verde. Cada una terminó con `the database
    accepted a row that should violate a CHECK constraint`. En ese momento
    `tickets_test` solo tenía `20261209182838_init` (`No pending migrations
    to apply`).
  - Verde: `npm run db:migrate` (código 0) aplicó
    `20261209185327_check_constraints` sobre `tickets` (0 filas en
    `Location`, `Trip`, `TicketType` y `PurchaseItem`) y respondió que el
    esquema quedó en sincronía. Antes de volver a probar se vaciaron las
    tablas de negocio de `tickets_test`: el rojo había dejado filas inválidas
    y el arranque de Jest migra antes de truncar. La primera repetición de
    las 7 pruebas falló porque Prisma informa la violación como
    `PrismaClientUnknownRequestError` con código PostgreSQL `23514`, no como
    `P2004`, y el nombre de la restricción va entre comillas escapadas. La
    aserción quedó en ese error, en `23514` y en el nombre de cada `CHECK`.
    Después, el mismo comando salió con código 0 (7/7). `npm test` salió con
    código 0: backend 2 suites y 9/9; frontend 1 suite y 5/5. `unit` y
    `concurrency` siguen sin archivos de prueba. Una segunda
    `npm run db:migrate` respondió `Already in sync` y salió con código 0.
    En `tickets` y en `tickets_test` hay 7 `CHECK` con los predicados del
    plan. `npm run lint` y `npm run format:check` salieron con código 0. No
    se ejecutaron seed ni reset · 2026-12-09

- [x] **T11 — Seed con fechas relativas y `db:reset`**
  - RF: RF-8, RF-10, RF-5 (viaje agotado), RF-3 (viajes de hoy)
  - Prioridad: Obligatorio
  - Depende de: T10
  - Alcance: `src/database/seed.ts` con los datos del plan (§3.1); carga solo
    si la base está vacía; el viaje agotado incluye sus compras confirmadas;
    `db:reset` borra, migra y vuelve a cargar.
  - Verificación: Integración y Comando — `RF-8: cada viaje sembrado tiene al
    menos un tipo`, `RF-10: máximo por defecto 10`, `invariante del contador
    en los datos sembrados`.
  - Hecho cuando: las pruebas pasan, `npm run db:seed` y `npm run db:reset`
    funcionan y `AGENTS.md` los marca como verificados.
  - Pruebas: `RF-8: cada viaje sembrado tiene al menos un tipo`, `RF-10:
    máximo por defecto 10`, `invariante del contador en los datos sembrados`,
    `RF-5: el viaje agotado sembrado incluye sus compras confirmadas`, `RF-3:
    el seed incluye un viaje que sale en dos horas y otro que ya salió`, `el
    seed no vuelve a cargar si la base ya tiene datos`
  - Rojo: `npm test -w backend -- --selectProjects integration --runInBand
    --testPathPatterns seed` salió con código 1. 1 suite fallida, 0 pruebas.
    Jest: `Cannot find module '../../../database/seed'`.
  - Verde: el mismo comando salió con código 0 (6/6). `npm test` salió con
    código 0: backend 3 suites y 15/15 (2 de humo, 7 de `CHECK` y 6 de seed)
    contra `tickets_test`; frontend 1 suite y 5/5. `unit` y `concurrency`
    siguen sin archivos. `npm run lint` y `npm run format:check` salieron con
    código 0. La primera `npm run db:seed`, con `tickets` vacía, salió con
    código 0 y cargó el catálogo. La segunda salió con código 0 y no volvió a
    cargar. `npm run db:reset` salió con código 0 contra `tickets` en
    `localhost:5432`: aplicó `20261209182838_init` y
    `20261209185327_check_constraints` y volvió a cargar el seed. No se borró
    el volumen ni `tickets_test`. Al terminar, `tickets` tiene 3 lugares, 47
    viajes, 87 tipos, 5 compras confirmadas, 5 partidas y 40 boletos; el
    máximo es 10 en todos los viajes. `AGENTS.md` marca `db:seed` y
    `db:reset` como verificados · 2026-12-09

## Fase 3 — Backend: base común y catálogo

- [x] **T12 — Errores uniformes y validación global**
  - RF: RF-35, RF-2 (base)
  - Prioridad: Obligatorio
  - Depende de: T9
  - Alcance: módulo `common`: `DomainError`, catálogo de códigos, filtro
    global de excepciones con `{ error: { code, message, details? } }`,
    `ValidationPipe` global con mensajes en español y `VALIDATION_ERROR`.
  - Verificación: Unitaria e Integración — `RF-35: un error inesperado
    responde 500 INTERNAL_ERROR sin trazas`, `RF-35: una ruta inexistente
    responde con el cuerpo uniforme`.
  - Hecho cuando: las pruebas pasan y ninguna respuesta de error incluye la
    traza.
  - Pruebas: `RF-35: un error inesperado responde 500 INTERNAL_ERROR sin
    trazas` (unitaria e integración), `RF-35: una ruta inexistente responde
    con el cuerpo uniforme`, `RF-35: un error de dominio responde con el
    cuerpo uniforme`, `RF-2: la validación global responde 400
    VALIDATION_ERROR con mensaje en español` (unitaria e integración)
  - Rojo: `npm test -w backend -- --selectProjects unit --runInBand
    --testPathPatterns http-errors` salió con código 1. 1 suite fallida, 0
    pruebas. Jest: `Cannot find module '../../src/common/domain-error'`.
    El mismo comando con `--selectProjects integration` salió con código 1.
    3 pruebas fallidas: el error inesperado respondió
    `{ message: "Internal server error", statusCode: 500 }`; la ruta
    inexistente respondió
    `{ error: "Not Found", message: "Cannot GET /api/ruta-inexistente", statusCode: 404 }`;
    la validación respondió 201 en lugar de 400.
  - Verde: esos dos comandos, ya con el filtro y el `ValidationPipe`, salieron
    con código 0 (6/6). `npm test` salió con código 0: backend 5 suites y
    21/21 contra `tickets_test` (las 15 anteriores, 3 unitarias y 3 de
    integración de errores); frontend 1 suite y 5/5. `concurrency` sigue sin
    archivos. `npm run lint` y `npm run format:check` salieron con código 0.
    Las respuestas de error afirmadas no incluyen `SECRET_STACK_TOKEN`,
    `stack` ni el texto en inglés de class-validator. No se ejecutaron seed
    ni reset · 2026-12-09

- [x] **T13 — Orígenes y destinos**
  - RF: RF-47, RF-48
  - Prioridad: Obligatorio
  - Depende de: T11, T12
  - Alcance: `GET /origins` y `GET /destinations?origin=` (lugares con al
    menos un viaje futuro, aunque esté agotado; 400 si falta `origin`;
    lista vacía si no existe).
  - Verificación: Integración — `RF-47: solo orígenes con viajes futuros,
    incluidos agotados`, `RF-48: destinos del origen`, `origen inexistente →
    lista vacía`, `falta origin → 400`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-47: solo orígenes con viajes futuros, incluidos agotados`,
    `RF-48: destinos del origen`, `origen inexistente → lista vacía`,
    `falta origin → 400`
  - Rojo: `npm test -w backend -- --selectProjects integration --runInBand
    --testPathPatterns origins-destinations` salió con código 1. 1 suite
    fallida, 4 pruebas. Las tres de lista esperaban 200 y recibieron 404;
    `falta origin → 400` esperaba 400 y recibió 404.
  - Verde: el mismo comando salió con código 0 (4/4). `npm test` salió con
    código 0: backend 6 suites y 25/25 contra `tickets_test` (las 21
    anteriores y 4 de orígenes y destinos); frontend 1 suite y 5/5.
    `concurrency` sigue sin archivos. `npm run lint` y `npm run format:check`
    salieron con código 0. No se ejecutaron seed ni reset · 2026-12-09

- [x] **T14 — Búsqueda de viajes por día local**
  - RF: RF-1, RF-2, RF-3, RF-49
  - Prioridad: Obligatorio
  - Depende de: T13
  - Alcance: `GET /trips` con DTO (tres parámetros obligatorios, fecha de
    calendario válida) y consulta parametrizada por rango del día en la zona
    del origen, excluyendo viajes salidos.
  - Verificación: Integración — `RF-1: viaje cerca de medianoche cae en el día
    del origen`, `RF-2: parámetro faltante o fecha inválida → 400`, `RF-3:
    excluye el viaje ya salido`, `RF-49: sin coincidencias o lugar inexistente
    → lista vacía`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-1: viaje cerca de medianoche cae en el día del origen`,
    `RF-2: parámetro faltante o fecha inválida → 400`, `RF-3: excluye el
    viaje ya salido`, `RF-49: sin coincidencias o lugar inexistente → lista
    vacía`
  - Rojo: `npm test -w backend -- --selectProjects integration --runInBand
    --testPathPatterns trip-search` salió con código 1. 1 suite fallida, 4
    pruebas. Las cuatro esperaban 200 o 400 y recibieron 404: `GET /trips`
    aún no existía.
  - Verde: el mismo comando salió con código 0 (4/4). `npm test` salió con
    código 0: backend 7 suites y 29/29 contra `tickets_test` (las 25
    anteriores y 4 de búsqueda); frontend 1 suite y 5/5. `concurrency` sigue
    sin archivos. `npm run lint` y `npm run format:check` salieron con código
    0. La base de desarrollo ya estaba en marcha (`venta-boletos-db-1`,
    healthy); no se ejecutaron seed ni reset. Cada resultado es `{ id }`.
    Tipos, `soldOut` y la hora con desfase quedan en T15; el detalle, en T16
    · 2026-12-09

- [x] **T15 — Forma del resultado de búsqueda**
  - RF: RF-4, RF-5, RF-9, RF-6 (formato de hora)
  - Prioridad: Obligatorio
  - Depende de: T14
  - Alcance: `TripSummary` con tipos (precio, disponibles), `soldOut` (ningún
    tipo con lugares) y `departureAt` con el desfase del origen vía `Intl`.
  - Verificación: Integración — `RF-4: incluye tipos con precio y
    disponibles`, `RF-5: agotado solo si ningún tipo tiene lugares`, `RF-9:
    viaje con generales agotados y preferentes libres no está agotado`,
    `RF-6: hora con desfase del origen`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-4: incluye tipos con precio y disponibles`, `RF-5: agotado
    solo si ningún tipo tiene lugares`, `RF-9: viaje con generales agotados y
    preferentes libres no está agotado`, `RF-6: hora con desfase del origen`
  - Rojo: `npm test -w backend -- --selectProjects integration --runInBand
    --testPathPatterns trip-summary` salió con código 1. 1 suite fallida, 4
    pruebas. `GET /trips` seguía respondiendo 200 con solo `{ id }`: RF-4
    esperaba el `TripSummary` y recibió únicamente `id`; RF-5 esperaba
    `soldOut` true y recibió `undefined`; RF-9 esperaba false y recibió
    `undefined`; RF-6 esperaba `originTimezone` `America/Merida` y recibió
    `undefined`.
  - Verde: el mismo comando salió con código 0 (4/4). `npm test` salió con
    código 0: backend 8 suites y 33/33 contra `tickets_test` (las 29
    anteriores y 4 de la forma del resultado); frontend 1 suite y 5/5.
    `concurrency` sigue sin archivos. `npm run lint` y `npm run format:check`
    salieron con código 0. La base de desarrollo ya estaba en marcha
    (`venta-boletos-db-1`, healthy); no se ejecutaron seed ni reset. Cada
    resultado es `TripSummary` (`id`, `origin`, `destination`,
    `originTimezone`, `departureAt` con desfase, `soldOut`, `ticketTypes` con
    `id`, `name`, `priceCents` y `available`), sin `maxTicketsPerPurchase`.
    El detalle sigue en T16 · 2026-12-09

- [x] **T16 — Detalle de viaje**
  - RF: RF-6, RF-7, RF-10
  - Prioridad: Obligatorio
  - Depende de: T15
  - Alcance: `GET /trips/:tripId` con `TripDetail` (añade
    `maxTicketsPerPurchase`); 404 `TRIP_NOT_FOUND` también con id mal
    formado.
  - Verificación: Integración — `RF-6: detalle con hora local y máximo`,
    `RF-7: id inexistente o mal formado → 404`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-6: detalle con hora local y máximo`, `RF-7: id inexistente
    o mal formado → 404`
  - Rojo: `npm test -w backend -- --selectProjects integration --runInBand
    --testPathPatterns trip-detail` salió con código 1. 1 suite fallida, 2
    pruebas. `GET /trips/:tripId` no existía. RF-6 esperaba 200 y recibió
    404. RF-7 esperaba 404 `TRIP_NOT_FOUND` («No se encontró el viaje.») y
    recibió 404 `NOT_FOUND` («No se encontró el recurso.»). Jest cortó el
    bucle en el id inexistente
    `00000000-0000-4000-8000-000000000000`; la misma prueba ya había pedido
    `no-es-un-uuid` y esa ruta tampoco existía.
  - Verde: el mismo comando salió con código 0 (2/2). `npm test` salió con
    código 0: backend 9 suites y 35/35 contra `tickets_test` (las 33
    anteriores y 2 del detalle; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0. La
    base de desarrollo ya estaba en marcha (`venta-boletos-db-1`, healthy);
    no se ejecutaron seed ni reset. `GET /trips/:tripId` responde
    `TripDetail`: `id`, `origin`, `destination`, `originTimezone`,
    `departureAt` con desfase del origen (`T23:30:00-06:00` en
    `America/Merida`), `soldOut`, `maxTicketsPerPurchase` (10, el default de
    la columna; la prueba no lo fija) y `ticketTypes` con `id`, `name`,
    `priceCents` y `available`. Un id inexistente o `no-es-un-uuid` responde
    404 `TRIP_NOT_FOUND` con mensaje «No se encontró el viaje.», sin `stack`.
    La búsqueda sigue sin `maxTicketsPerPurchase`. No se inició T17 ·
    2026-12-09

## Fase 4 — Backend: pago y utilidades de compra

- [x] **T17 — Pasarela de pago simulada**
  - RF: RF-44, RF-45, RF-59
  - Prioridad: Obligatorio
  - Depende de: T12
  - Alcance: interfaz `PaymentGateway` y `SimulatedPaymentGateway` que lee
    `PAYMENT_SIMULATION_MODE` (`approve` por defecto, `decline`, `fail`).
  - Verificación: Unitaria — `RF-45: aprueba por defecto`, `RF-44: rechaza en
    modo decline`, `RF-59: lanza error en modo fail`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-45: aprueba por defecto`, `RF-44: rechaza en modo decline`,
    `RF-59: lanza error en modo fail`
  - Rojo: `npm test -w backend -- --selectProjects unit --testPathPatterns
    simulated-payment-gateway` salió con código 1. 1 suite fallida, 0 pruebas
    ejecutadas. Jest no cargó el archivo: no existía
    `src/backend/src/payments/simulated-payment-gateway`. La interfaz
    `PaymentGateway` ya estaba desde T12.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 10 suites y 38/38 (las 35 anteriores y 3 unitarias de
    la pasarela; Jest reportó 2 proyectos, `unit` e `integration`;
    `concurrency` sigue sin archivos); frontend 1 suite y 5/5. `npm run lint`
    y `npm run format:check` salieron con código 0. La base de desarrollo ya
    estaba en marcha (`venta-boletos-db-1`, healthy); no se ejecutaron seed
    ni reset. Sin `PAYMENT_SIMULATION_MODE`, o con `approve`, `charge`
    resuelve `APPROVED`. Con `decline`, resuelve `DECLINED`. Con `fail`, la
    promesa se rechaza. El simulador ignora el cuerpo del cobro.
    `AppModule.register` inyecta `SimulatedPaymentGateway` salvo que la
    fábrica de pruebas pase otro proveedor. Ninguna ruta cobra todavía. No
    se inició T18 · 2026-12-09

- [x] **T18 — Folio, máscara de correo, normalización de folio y total**
  - RF: RF-13, RF-62, RF-60, RF-15
  - Prioridad: Obligatorio
  - Depende de: T1
  - Alcance: generador de folio con `crypto` (8 caracteres, alfabeto sin
    `0 O 1 I L`); máscara de correo; normalización del folio consultado;
    cálculo del total en centavos.
  - Verificación: Unitaria — `RF-13: longitud, alfabeto y sin ambiguos`,
    `RF-62: s***@gmail.com`, `RF-60: recorta y pasa a mayúsculas`, `RF-15:
    suma precio × cantidad por tipo`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-13: longitud, alfabeto y sin ambiguos`, `RF-62:
    s***@gmail.com`, `RF-60: recorta y pasa a mayúsculas`, `RF-15: suma
    precio × cantidad por tipo`
  - Rojo: `npm test -w backend -- --selectProjects unit --testPathPatterns
    purchase-utilities` salió con código 1. 1 suite fallida, 0 pruebas
    ejecutadas. Jest no cargó el archivo: no existía
    `src/backend/src/purchases/folio` (el import se detuvo ahí; tampoco
    existían la máscara ni el total).
  - Verde: el mismo comando salió con código 0 (4/4). `npm test` salió con
    código 0: backend 11 suites y 42/42 (las 38 anteriores y 4 unitarias de
    estas utilidades; Jest reportó 2 proyectos, `unit` e `integration`;
    `concurrency` sigue sin archivos); frontend 1 suite y 5/5. `npm run lint`
    y `npm run format:check` salieron con código 0. La base de desarrollo ya
    estaba en marcha; Jest aplicó las migraciones sobre `tickets_test` y
    respondió que no había pendientes. No se ejecutaron seed ni reset.
    `generateFolio` usa `crypto.randomInt` sobre un alfabeto de 31 caracteres
    (sin `0`, `O`, `1`, `I` ni `L`) y devuelve 8 mayúsculas. `maskEmail`
    deja el primer carácter local, `***` y el dominio (`sebastian@gmail.com`
    → `s***@gmail.com`). `normalizeFolio` recorta y pasa a mayúsculas
    (`  k7xm4qpa  ` → `K7XM4QPA`). `calculatePurchaseTotalCents` suma
    precio × cantidad (2 × 65000 + 1 × 95000 = 225000). Ninguna ruta las
    usa todavía. El reintento por colisión sigue en T26, la consulta en T29
    y el cobro del total en T22. No se inició T19 · 2026-12-09

- [x] **T19 — Normalización de nombres y correo**
  - RF: RF-65
  - Prioridad: Obligatorio
  - Depende de: T1
  - Alcance: funciones de transformación usadas por los DTO: recorte,
    espacios internos reducidos, NFC y mayúsculas en nombres; recorte y
    minúsculas en correo.
  - Verificación: Unitaria — `RF-65: " ana   lópez " → "ANA LÓPEZ"`, `RF-65:
    formas Unicode equivalentes quedan iguales`, `RF-65: solo espacios →
    vacío`, `RF-65: correo en minúsculas`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-65: " ana   lópez " → "ANA LÓPEZ"`, `RF-65: formas Unicode
    equivalentes quedan iguales`, `RF-65: solo espacios → vacío`, `RF-65:
    correo en minúsculas`
  - Rojo: `npm test -w backend -- --selectProjects unit --testPathPatterns
    normalize-contact` salió con código 1. 1 suite fallida, 0 pruebas
    ejecutadas. Jest no cargó el archivo: no existía
    `src/backend/src/purchases/normalize-email` (el import se detuvo ahí;
    tampoco existía `normalize-name`).
  - Verde: el mismo comando salió con código 0 (4/4). `npm test` salió con
    código 0: backend 12 suites y 46/46 (las 42 anteriores y 4 unitarias de
    estas utilidades; Jest reportó 2 proyectos, `unit` e `integration`;
    `concurrency` sigue sin archivos); frontend 1 suite y 5/5. `npm run lint`
    y `npm run format:check` salieron con código 0. Jest aplicó las
    migraciones sobre `tickets_test` y respondió que no había pendientes. No
    se ejecutaron seed ni reset. `normalizeName` recorta, reduce a uno los
    espacios internos repetidos, aplica NFC y pasa a mayúsculas
    (` ana   lópez ` → `ANA LÓPEZ`; las formas NFC y NFD de lópez quedan
    `LÓPEZ`; solo espacios → vacío). `normalizeEmail` recorta y pasa a
    minúsculas (`  Ana@Example.COM  ` → `ana@example.com`; solo espacios →
    vacío). Ningún DTO ni ruta las usa todavía. La integración en el DTO
    sigue en T21. No se inició T20 · 2026-12-09

- [x] **T20 — Huella canónica de la solicitud**
  - RF: RF-51, RF-46
  - Prioridad: Obligatorio
  - Depende de: T19
  - Alcance: SHA-256 de la representación canónica (viaje, contacto e ítems
    normalizados, tipos en 0 descartados, tipos ordenados por id, orden de
    pasajeros respetado) más la huella del token.
  - Verificación: Unitaria — `RF-51: el orden de los tipos y los tipos en cero
    no cambian la huella`, `RF-51: otro pasajero, cantidad o token sí la
    cambian`, `RF-46: la huella no contiene el token en claro`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-51: el orden de los tipos y los tipos en cero no cambian la
    huella`, `RF-51: otro pasajero, cantidad o token sí la cambian`, `RF-46:
    la huella no contiene el token en claro`
  - Rojo: `npm test -w backend -- --selectProjects unit --testPathPatterns
    request-hash` salió con código 1. 1 suite fallida, 0 pruebas ejecutadas.
    Jest no cargó el archivo: no existía
    `src/backend/src/purchases/request-hash`.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 13 suites y 49/49 (las 46 anteriores y 3 unitarias de
    la huella; Jest reportó 2 proyectos, `unit` e `integration`;
    `concurrency` sigue sin archivos); frontend 1 suite y 5/5. `npm run lint`
    y `npm run format:check` salieron con código 0. Jest aplicó las
    migraciones sobre `tickets_test` y respondió que no había pendientes. No
    se ejecutaron seed ni reset. `hashPurchaseRequest` devuelve el SHA-256
    hex de un JSON con viaje, contacto ya normalizado, ítems de cantidad
    distinta de 0 ordenados por id de tipo (pasajeros en el orden recibido,
    también normalizados) y el SHA-256 del token. Reordenar tipos, un tipo
    en 0 o variar espacios, mayúsculas o NFC no cambia la huella. Otro
    pasajero, el orden de los pasajeros, la cantidad, el token, el viaje o
    el contacto sí la cambian. La huella tiene 64 hex y no contiene
    `tok_live_Secret-Payment-Token`. Ninguna ruta la usa todavía. La
    comparación de reintentos sigue en T27. No se inició T21 · 2026-12-09

## Fase 5 — Backend: compra

- [x] **T21 — DTO de compra y controladores por canal (validación)**
  - RF: RF-18, RF-19, RF-20 (formato), RF-63, RF-64, RF-66, RF-28, RF-36,
    RF-65 (integrado)
  - Prioridad: Obligatorio
  - Depende de: T12, T19
  - Alcance: DTO de compra con `class-validator` y `class-transformer`;
    encabezado `Idempotency-Key` obligatorio y con formato;
    `WebPurchasesController` (`POST /web/purchases`) y
    `PosPurchasesController` (`POST /pos/purchases`) que validan y delegan en
    `PurchasesService` (aún sin lógica).
  - Verificación: Integración — un caso por regla, cada uno → 400 con
    detalle: `RF-18` contacto, `RF-19` pasajeros, `RF-20` cantidad no
    entera, `RF-63` total cero, `RF-64` tipo repetido, `RF-66` longitudes,
    `RF-28` sin clave o con formato inválido, `RF-36` sin token.
  - Hecho cuando: las pruebas pasan en ambas rutas.
  - Pruebas: `RF-18: contacto inválido → 400 en web y punto de venta`,
    `RF-19: pasajeros no coinciden con la cantidad → 400 en web y punto de
    venta`, `RF-20: cantidad no entera → 400 en web y punto de venta`,
    `RF-63: total de boletos en cero → 400 en web y punto de venta`,
    `RF-64: tipo de boleto repetido → 400 en web y punto de venta`,
    `RF-65: solo espacios cuenta como vacío → 400 en web y punto de venta`,
    `RF-66: nombre que excede 100 caracteres → 400 en web y punto de venta`,
    `RF-28: sin clave de idempotencia → 400 en web y punto de venta`,
    `RF-28: clave con formato inválido → 400 en web y punto de venta`,
    `RF-36: sin token de pago → 400 en web y punto de venta`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns purchase-validation` salió con código 1. 1 suite
    fallida, 10 pruebas fallidas. Cada una esperaba 400 y recibió 404 en
    `POST /api/web/purchases`: la ruta no existía y el assert cortó antes
    del punto de venta.
  - Verde: el mismo comando salió con código 0 (10/10), en `POST
    /web/purchases` y `POST /pos/purchases`. `npm test` salió con código 0:
    backend 14 suites y 59/59 (las 49 anteriores y 10 de integración de
    esta validación; Jest reportó 2 proyectos, `unit` e `integration`;
    `concurrency` sigue sin archivos); frontend 1 suite y 5/5. `npm run
    lint` y `npm run format:check` salieron con código 0. Jest aplicó las
    migraciones sobre `tickets_test` y respondió que no había pendientes.
    No se ejecutaron seed ni reset. El DTO usa `normalizeName` y
    `normalizeEmail` antes de validar. Correo inválido, pasajeros que no
    coinciden con la cantidad, cantidad 1.5, total cero, tipo repetido,
    nombre de 101 caracteres, clave ausente o `abc`, y pago sin token
    responden 400 `VALIDATION_ERROR` con `details` en ambas rutas. Solo
    espacios en nombre o correo quedan vacíos y se rechazan. Los
    controladores delegan en `PurchasesService`, que todavía no registra
    ni cobra. El tipo de otro viaje sigue en T23, el cobro en T22, la
    colisión de folio en T26 y la consulta en T29. No se inició T22 ·
    2026-12-09

- [x] **T22 — Compra confirmada (camino feliz)**
  - RF: RF-11, RF-12, RF-14, RF-15, RF-16, RF-17, RNF-2
  - Prioridad: Obligatorio
  - Depende de: T10, T17, T18, T20, T21
  - Alcance: `PurchasesService`: transacción 1 (actualización condicional
    por tipo en orden de id e inserción *PENDING* con detalle), cobro con el
    proveedor, transacción 2 (`CONFIRMED` y un boleto por pasajero);
    respuesta 201 `Purchase`; canal fijado por la ruta.
  - Verificación: Integración — `RF-11/RF-12: compra mixta confirmada con un
    boleto por pasajero`, `RF-15/RF-16: el proveedor falso recibe el total`,
    `RF-17: canal según la ruta aunque el cuerpo diga otro`, `RNF-2:
    available descontado igual a boletos emitidos`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-11/RF-12: compra mixta confirmada con un boleto por
    pasajero`, `RF-15/RF-16: el proveedor falso recibe el total`, `RF-17:
    canal según la ruta aunque el cuerpo diga otro`, `RNF-2: available
    descontado igual a boletos emitidos`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns confirmed-purchase` salió con código 1. 1 suite
    fallida, 4 pruebas fallidas. Cada una esperaba 201 y recibió 500:
    `PurchasesService.create` todavía lanzaba porque el registro no estaba
    implementado. Jest respondió que no había migraciones pendientes.
  - Verde: el mismo comando salió con código 0 (4/4). `npm test` salió con
    código 0: backend 15 suites y 63/63 (las 59 anteriores y 4 de
    integración de esta compra; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. `POST /web/purchases`
    y `POST /pos/purchases` responden 201 `Purchase`. La transacción 1
    descuenta `available` si alcanza (`available >= n`), en orden de id, e
    inserta la compra `PENDING` con el detalle (cantidad y precio del
    catálogo), el folio, la clave y `requestHash`. El cobro va después, con
    el total, `MXN`, el folio, la clave y el token. Si el proveedor aprueba,
    la transacción 2 deja `CONFIRMED` y un boleto por pasajero. Una compra
    de 2 generales a 65000 y 1 preferente a 95000 confirma tres boletos
    (uuid, tipo y nombre normalizado), total 225000; durante el cobro la
    fila sigue `PENDING`, con dos ítems y cero boletos. El correo de la
    respuesta va enmascarado (`a***@gmail.com`) y en la base queda
    `ana@gmail.com`, sin el token. La ruta fija el canal: un cuerpo con
    `channel` `POS` en web se guarda como `WEB`, y uno con `WEB` en el punto
    de venta se guarda como `POS`. El disponible baja 2 y 1, igual a los
    boletos de esa compra, y con los confirmados suma la capacidad. Si el
    viaje no está, el tipo no es del viaje, el `UPDATE` no afecta filas o
    el cobro no aprueba, el servicio lanza un error interno: no son el 404,
    el 400, el 409 ni el 201 `REJECTED` de T23–T25. No hay reintento de
    folio, idempotencia ni consulta. El frontend sigue con mocks. No se
    inició T23 · 2026-12-09

- [x] **T23 — Rechazos que dependen de la base**
  - RF: RF-20 (tipo ajeno al viaje), RF-21, RF-22, RF-23
  - Prioridad: Obligatorio
  - Depende de: T22
  - Alcance: validaciones del servicio antes de la transacción 1.
  - Verificación: Integración — `RF-20: tipo de otro viaje → 400`, `RF-21:
    exceso del máximo → 400`, `RF-22: viaje inexistente → 404`, `RF-23: viaje
    salido → 409 TRIP_DEPARTED sin registro`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-20: tipo de otro viaje → 400`, `RF-21: exceso del máximo →
    400`, `RF-22: viaje inexistente → 404`, `RF-23: viaje salido → 409
    TRIP_DEPARTED sin registro`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns purchase-rejections` salió con código 1. 1 suite
    fallida, 4 pruebas fallidas. `RF-20` esperaba 400 y recibió 500.
    `RF-21` esperaba 400 y recibió 201. `RF-22` esperaba 404 y recibió 500.
    `RF-23` esperaba 409 y recibió 201. Jest respondió que no había
    migraciones pendientes.
  - Verde: el mismo comando salió con código 0 (4/4). `npm test` salió con
    código 0: backend 16 suites y 67/67 (las 63 anteriores y 4 de
    integración de estos rechazos; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. Antes de la
    transacción 1, `PurchasesService` rechaza en `POST /web/purchases`: un
    tipo que pertenece a otro viaje responde 400 `VALIDATION_ERROR` con
    `items.0.ticketTypeId` y «no pertenece al viaje»; 3 boletos cuando
    `maxTicketsPerPurchase` es 2 (capacidad 10) responden 400 con `items` y
    «excede el máximo por compra»; el uuid
    `00000000-0000-4000-8000-000000000000` responde 404 `TRIP_NOT_FOUND`,
    «No se encontró el viaje.»; un viaje salido hace 2 horas responde 409
    `TRIP_DEPARTED`, «El viaje ya salió.». En los cuatro no hay compra y no
    se llama al proveedor. En RF-20, RF-21 y RF-23 el disponible no cambia.
    El cuerpo no trae `stack`. El cupo insuficiente sigue en T24, el pago
    rechazado en T25,
    la colisión de folio en T26, la idempotencia en T27 y la consulta en
    T29. El frontend sigue con mocks. No se inició T24 · 2026-12-09

- [x] **T24 — Cupo insuficiente y lugares ocupados durante el cobro**
  - RF: RF-24, RF-25, RF-56
  - Prioridad: Obligatorio
  - Depende de: T22
  - Alcance: si un `UPDATE` afecta 0 filas, rollback y 409
    `INSUFFICIENT_CAPACITY` sin llamar al proveedor.
  - Verificación: Integración — `RF-24: cupo insuficiente (también mixto) →
    409 sin registro`, `RF-25: no se llama al proveedor`, `RF-56: con una
    compra en cobro (proveedor lento) otra compra no ve sus lugares`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-24: cupo insuficiente (también mixto) → 409 sin registro`,
    `RF-25: no se llama al proveedor`, `RF-56: con una compra en cobro
    (proveedor lento) otra compra no ve sus lugares`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns insufficient-capacity` salió con código 1. 1 suite
    fallida, 3 pruebas fallidas. `RF-24`, `RF-25` y `RF-56` esperaban 409 y
    recibieron 500. En RF-56 la compra en cobro ya estaba `PENDING` con
    `available` 0; la otra compra no recibía el conflicto de cupo. Jest
    respondió que no había migraciones pendientes. Un primer intento de
    RF-56 agotó el tiempo porque la petición en vuelo no se enviaba hasta
    esperarla; al dispararla, el mismo comando falló por el 500.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 17 suites y 70/70 (las 67 anteriores y 3 de
    integración de este cupo; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. Si el `UPDATE`
    condicional afecta 0 filas, la transacción se revierte y `POST
    /web/purchases` responde 409 `INSUFFICIENT_CAPACITY`, «No hay cupo
    suficiente.», sin `stack`. Pedir 3 generales cuando hay 2 no deja
    compra y el disponible sigue en 2. Una mixta de 1 general (hay 5) y 2
    preferentes (hay 1) tampoco deja compra ni cambia ningún disponible. En
    el caso de 3 sobre 2 no se llama al proveedor. Con el último lugar
    apartado por una compra web cuyo proveedor no responde, la fila está
    `PENDING`, sin boletos y `available` es 0; `POST /pos/purchases` por
    ese lugar recibe el mismo 409, sin registro y sin segundo cobro. Al
    aprobar, la primera queda `CONFIRMED` con un boleto. El pago rechazado
    sigue en T25, la colisión de folio en T26, la idempotencia en T27, la
    consulta en T29 y las compras simultáneas en T31. El frontend sigue con
    mocks. No se inició T25 · 2026-12-09

- [x] **T25 — Pago rechazado, falla y tiempo límite**
  - RF: RF-26, RF-54, RF-57, RF-58
  - Prioridad: Obligatorio
  - Depende de: T24
  - Alcance: transacción 2 en rechazo: `REJECTED` y devolución de lugares;
    excepción o `PAYMENT_TIMEOUT_MS` tratados como rechazo; 201 con la
    compra.
  - Verificación: Integración — `RF-26/RF-54: rechazo → 201 REJECTED sin
    boletos`, `RF-57: lugares devueltos`, `RF-58: proveedor que falla o no
    responde → REJECTED y lugares devueltos`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-26/RF-54: rechazo → 201 REJECTED sin boletos`, `RF-57:
    lugares devueltos`, `RF-58: proveedor que falla o no responde → REJECTED
    y lugares devueltos`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns payment-rejected` salió con código 1. 1 suite
    fallida, 3 pruebas fallidas. `RF-26/RF-54`, `RF-57` y `RF-58` esperaban
    201 y recibieron 500. En RF-58 la prueba se detuvo en la excepción del
    proveedor; el caso que no responde no llegó a ejecutarse. Jest respondió
    que no había migraciones pendientes.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 18 suites y 73/73 (las 70 anteriores y 3 de
    integración de este rechazo; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. Si el proveedor
    responde `DECLINED`, `POST /web/purchases` responde 201 con la compra
    `REJECTED`: folio, canal, viaje, contacto con correo enmascarado, ítems
    y total, sin `tickets`, sin `error` y sin `stack`. La fila queda
    `REJECTED` y sin boletos. En una mixta de 2 generales (había 8) y 1
    preferente (había 4), durante el cobro el disponible ya es 6 y 3; al
    rechazar vuelve a 8 y 4. Si el proveedor lanza un error, pedir 2
    generales deja el disponible en 6 y la compra `REJECTED` sin boletos.
    Si no responde y `PAYMENT_TIMEOUT_MS` es 50, la respuesta llega en
    menos de 10 s, el lugar se devuelve y un `APPROVED` tardío no confirma
    la compra ni emite boletos. La colisión de folio sigue en T26, la
    idempotencia en T27, la consulta en T29 y el barrido en T30. El
    frontend sigue con mocks. No se inició T26 · 2026-12-09

- [x] **T26 — Reintento ante colisión de folio**
  - RF: RF-13
  - Prioridad: Importante
  - Depende de: T22
  - Alcance: ante choque con la restricción única del folio, se genera otro
    (hasta 3 intentos).
  - Verificación: Integración — `RF-13: generador forzado a repetir un folio
    existente → la compra se registra con otro folio`.
  - Hecho cuando: la prueba pasa.
  - Pruebas: `RF-13: generador forzado a repetir un folio existente → la
    compra se registra con otro folio`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns folio-collision` salió con código 1. 1 suite
    fallida, 1 prueba fallida. Esperaba 201 y recibió 500: el generador
    devolvió el folio ya ocupado `K7XM4QPA` y la inserción chocó con la
    restricción única, sin reintento. Jest respondió que no había
    migraciones pendientes.
  - Verde: el mismo comando salió con código 0 (1/1). `npm test` salió con
    código 0: backend 19 suites y 74/74 (las 73 anteriores y 1 de
    integración de esta colisión; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. Si el folio choca
    con la restricción única, la transacción 1 se revierte y se genera
    otro, hasta 3 intentos. Con el generador forzado a devolver primero
    `K7XM4QPA` (ya registrado en otra compra) y después `ABCDEFGH`,
    `POST /web/purchases` responde 201 `CONFIRMED` con folio `ABCDEFGH`.
    La compra previa conserva `K7XM4QPA`. El cobro usa `ABCDEFGH` y el
    disponible baja 1. La idempotencia sigue en T27, la consulta en T29
    y el barrido en T30. El frontend sigue con mocks. No se inició T27 ·
    2026-12-09

- [x] **T27 — Idempotencia: reintento igual, datos distintos y canales**
  - RF: RF-29, RF-30, RF-51, RF-67
  - Prioridad: Obligatorio
  - Depende de: T25
  - Alcance: búsqueda inicial por (canal, clave): misma huella devuelve la
    original; otra huella → 409 `IDEMPOTENCY_KEY_REUSED`.
  - Verificación: Integración — `RF-29: reintento igual devuelve la original
    sin cobrar ni descontar`, `RF-30/RF-51: misma clave con otro pasajero o
    token → 409`, `RF-67: misma clave en web y POS → dos compras`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-29: reintento igual devuelve la original sin cobrar ni
    descontar`, `RF-30/RF-51: misma clave con otro pasajero o token → 409`,
    `RF-67: misma clave en web y POS → dos compras`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns purchase-idempotency` salió con código 1. 1 suite
    fallida, 3 pruebas fallidas. RF-29 esperaba 201 en el reintento y
    recibió 500. RF-30 esperaba 409 y recibió 500. RF-67 creó las dos
    compras y falló en el reintento de la web: esperaba 201 y recibió 500.
    No había búsqueda por (canal, clave): la segunda inserción chocaba con
    la restricción única. Jest respondió que no había migraciones
    pendientes.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 20 suites y 77/77 (las 74 anteriores y 3 de
    integración de esta idempotencia; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. Antes de reservar,
    `PurchasesService` busca por (canal, clave). Si la compra está
    `CONFIRMED` o `REJECTED` y la huella coincide, responde 201 con el
    mismo cuerpo, sin otro cobro y sin volver a descontar. Si la huella
    no coincide, responde 409 `IDEMPOTENCY_KEY_REUSED`. La misma clave en
    web y punto de venta deja dos compras, y cada reintento devuelve la
    de su canal. Una clave en `PENDING`, el choque al insertar y el
    reintento tras un error sin registro siguen en T28. La consulta sigue
    en T29 y el barrido en T30. El frontend sigue con mocks. No se inició
    T28 · 2026-12-09

- [x] **T28 — Idempotencia: compra en cobro, choque de clave y reintento tras error**
  - RF: RF-52, RF-53, RF-70, RF-31 (camino del choque)
  - Prioridad: Obligatorio
  - Depende de: T27
  - Alcance: clave en *PENDING* → 409 `IDEMPOTENCY_IN_PROGRESS`; choque con
    la restricción única al insertar se revierte y se resuelve como la
    búsqueda inicial; una clave cuyo intento terminó en error sin registro se
    procesa como nueva.
  - Verificación: Integración — `RF-70: clave en cobro → 409 sin otro cobro`,
    `RF-53: tras 409 por cupo, la misma clave se procesa como nueva`,
    `RF-31: choque en la inserción no crea una segunda compra`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-70: clave en cobro → 409 sin otro cobro`, `RF-53: tras 409
    por cupo, la misma clave se procesa como nueva`, `RF-31: choque en la
    inserción no crea una segunda compra`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns purchase-idempotency-reservation` salió con código 1.
    1 suite fallida, 2 pruebas fallidas y 1 aprobada. RF-70 esperaba 409 y
    recibió 500: la segunda solicitud, con la compra todavía `PENDING`,
    intentaba insertar otra vez y la restricción única acababa en error
    interno. RF-31 también esperaba 409 y recibió 500: las dos solicitudes
    pasaron la búsqueda (esperaban el bloqueo de la fila del tipo) y el
    choque al insertar no se resolvía como la búsqueda inicial. RF-53 pasó
    sin código nuevo: el 409 por cupo ya revierte la transacción y no deja
    fila, así que la misma clave se procesó como compra nueva. No se
    reescribió: la prueba afirma ese RF (otro folio, un cobro, un boleto y
    el disponible en 0). Jest respondió que no había migraciones pendientes.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 21 suites y 80/80 (las 77 anteriores y 3 de
    integración de esta tarea; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. Si la compra de la
    clave sigue `PENDING`, `POST /web/purchases` responde 409
    `IDEMPOTENCY_IN_PROGRESS`, «Hay una compra en curso con esta clave.»,
    sin `stack`, sin otro cobro y sin otra compra; el disponible no baja
    otra vez. Ocurre igual si el segundo intento trae otro pasajero
    (RF-70, RF-52). Cuando el primero termina `CONFIRMED`, el reintento
    igual responde 201 con el mismo cuerpo y sigue habiendo un solo cobro.
    Si la inserción choca con la restricción única `(channel,
    idempotencyKey)`, la transacción se revierte y se resuelve como la
    búsqueda inicial: mientras la ganadora sigue en cobro, la perdedora
    responde 409 `IDEMPOTENCY_IN_PROGRESS`; queda una compra, un cobro y
    el disponible baja 1; al aprobar, esa compra queda `CONFIRMED` con un
    boleto (RF-31). Tras un 409 `INSUFFICIENT_CAPACITY` no queda fila: al
    liberarse el lugar, la misma clave registra una compra nueva
    `CONFIRMED` (RF-53, RF-52). La consulta sigue en T29, el barrido en
    T30 y las compras simultáneas en T31. El frontend sigue con mocks. No
    se inició T29 · 2026-12-09

- [x] **T29 — Consulta por folio**
  - RF: RF-32, RF-33, RF-34, RF-60, RF-62
  - Prioridad: Obligatorio
  - Depende de: T25
  - Alcance: `GET /purchases/:folio` (`PurchaseLookupController`); folio
    normalizado; 404 `PURCHASE_NOT_FOUND` si no existe, está mal formado o
    sigue en *PENDING*.
  - Verificación: Integración — `RF-32/RF-62: datos con correo enmascarado`,
    `RF-33: boletos solo en confirmada`, `RF-34: folio inexistente → 404`,
    `RF-60: folio con minúsculas y espacios`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-32/RF-62: datos con correo enmascarado`, `RF-33: boletos
    solo en confirmada`, `RF-34: folio inexistente → 404`, `RF-60: folio con
    minúsculas y espacios`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns purchase-lookup` salió con código 1. 1 suite fallida,
    4 pruebas fallidas. `RF-32/RF-62`, `RF-33` y `RF-60` esperaban 200 y
    recibieron 404: no existía `GET /purchases/:folio`. `RF-34` esperaba 404
    `PURCHASE_NOT_FOUND`, «No se encontró la compra.», y recibió 404
    `NOT_FOUND`, «No se encontró el recurso.», tanto para `ZZZZZZZZ` y
    `no-es-un-folio` como para el folio de una compra que seguía `PENDING`.
    Jest respondió que no había migraciones pendientes.
  - Verde: el mismo comando salió con código 0 (4/4). `npm test` salió con
    código 0: backend 22 suites y 84/84 (las 80 anteriores y 4 de
    integración de esta consulta; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. `GET /purchases/:folio`
    normaliza el folio (recorte y mayúsculas) y responde 200 `Purchase`.
    Una compra `CONFIRMED` trae estado, viaje, contacto `ANA LÓPEZ`, correo
    `s***@gmail.com` (la fila guarda `sebastian@gmail.com`), total 225000,
    canal `WEB`, ítems y tres boletos con id, tipo y pasajero (RF-32, RF-62,
    RF-33). Una `REJECTED` trae los mismos datos de la compra, correo
    `l***@example.com`, y no incluye `tickets`. Un folio en minúsculas con
    espacios exteriores devuelve esa compra y el folio en mayúsculas
    (RF-60). `ZZZZZZZZ`, `no-es-un-folio` y una compra que sigue `PENDING`
    responden 404 `PURCHASE_NOT_FOUND`, «No se encontró la compra.», sin
    `stack`; la fila `PENDING` permanece (RF-34). El barrido sigue en T30.
    El frontend sigue con mocks. No se inició T30 · 2026-12-09

- [x] **T30 — Barrido de compras *PENDING* al arrancar**
  - RF: RF-57, RF-58 (ningún lugar retenido)
  - Prioridad: Importante
  - Depende de: T25
  - Alcance: `PurchaseSweeper` al iniciar: compras *PENDING* con más de
    `PAYMENT_TIMEOUT_MS` + 30 s devuelven lugares y se borran.
  - Verificación: Integración — `RF-58: una PENDING antigua se barre y
    devuelve sus lugares`, `una PENDING reciente no se toca`.
  - Hecho cuando: las pruebas pasan.
  - Pruebas: `RF-58: una PENDING antigua se barre y devuelve sus lugares`,
    `una PENDING reciente no se toca`
  - Rojo: `npm test -w backend -- --selectProjects integration
    --testPathPatterns purchase-sweeper` salió con código 1. 1 suite
    fallida, 1 prueba fallida y 1 aprobada. `RF-58` esperaba que la compra
    ya no existiera y seguía en la base, con folio `K7XM4QPA` y estado
    `PENDING`: no había barrido al arrancar. `una PENDING reciente no se
    toca` pasó sin código nuevo, porque nada borra esa compra. No se
    reescribió: afirma que una `PENDING` dentro del margen permanece, con
    su partida y el disponible sin cambios. Jest respondió que no había
    migraciones pendientes.
  - Verde: el mismo comando salió con código 0 (2/2). `npm test` salió con
    código 0: backend 23 suites y 86/86 (las 84 anteriores y 2 de
    integración de este barrido; Jest reportó 2 proyectos, `unit` e
    `integration`; `concurrency` sigue sin archivos); frontend 1 suite y
    5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. Al iniciar,
    `PurchaseSweeper` borra las compras `PENDING` con más de
    `PAYMENT_TIMEOUT_MS` + 30 s y devuelve sus lugares. Con el tiempo
    límite en 60000, una `PENDING` de 2 generales y 1 preferente
    (disponible 6 y 3) más antigua que ese margen desaparece: el
    disponible vuelve a 8 y 4, y no quedan partidas ni boletos (RF-58,
    RF-57). Una `CONFIRMED` igual de antigua permanece, folio `HGFEDCBA`,
    disponible 7. Una `PENDING` de un general dentro del margen (tiempo
    límite + 15 s) sigue `PENDING`, folio `ABCDEFGH`, con su partida y el
    disponible en 4. El frontend sigue con mocks. No se inició T31 ·
    2026-12-09

- [x] **T31 — Prueba de concurrencia por ambos canales**
  - RF: RF-27, RF-31, RNF-1, RNF-2
  - Prioridad: Obligatorio
  - Depende de: T28
  - Alcance: `src/backend/test/concurrency`: tipo con capacidad 5 y decenas
    de compras simultáneas repartidas entre web y POS; variante mixta de dos
    tipos; variante con la misma clave simultánea.
  - Verificación: Concurrencia — `RNF-1/RF-27: exactamente 5 confirmadas,
    available = 0, 5 boletos, el resto 409`, `RF-27: compras mixtas sin
    interbloqueo ni sobreventa`, `RF-31: misma clave simultánea → una sola
    compra`, `RNF-2: invariante del contador`. Rojo demostrado quitando a
    propósito la condición `available >= n` y restaurándola.
  - Hecho cuando: las pruebas pasan de forma repetida (3 ejecuciones
    seguidas) y la rotura deliberada queda registrada.
  - Pruebas: `RNF-1/RF-27: exactamente 5 confirmadas, available = 0, 5
    boletos, el resto 409`, `RF-27: compras mixtas sin interbloqueo ni
    sobreventa`, `RF-31: misma clave simultánea → una sola compra`,
    `RNF-2: invariante del contador`
  - Rojo: la primera ejecución, con el `UPDATE` condicional de T24 todavía
    en su sitio, salió con código 0 (4/4): la protección ya existía. Se
    quitó `available: { gte: line.quantity }` en `reservePurchase` y el mismo
    comando (`npm test -w backend -- --selectProjects concurrency
    --testPathPatterns concurrent-purchases`) salió con código 1. 1 suite
    fallida, 2 pruebas fallidas y 2 aprobadas. `RNF-1/RF-27` esperaba
    `{ 201: 5, 409: 25 }` y recibió `{ 201: 5, 500: 25 }`. Antes de soltar
    el cobro ya había 5 `PENDING`, `available` 0 y cero boletos, y las otras
    25 respuestas ya habían terminado: esas 25 fueron 500, no 409
    `INSUFFICIENT_CAPACITY`. `RF-27` mixta esperaba `{ 201: 3, 409: 27 }` y
    recibió `{ 201: 3, 500: 27 }`; antes de soltar el cobro había 3
    `PENDING`, general en 2, preferente en 0 y cero boletos. Sin la
    condición, el `UPDATE` sigue afectando la fila y no lanza
    `INSUFFICIENT_CAPACITY`; el `CHECK available >= 0` aborta el decremento
    de más y el filtro responde 500. El cupo confirmado no quedó negativo.
    `RF-31` y `RNF-2` pasaron en esa ejecución: esos casos tienen cupo de
    sobra y no ejercen `available >= n`. Se restauró la condición. Jest
    respondió que no había migraciones pendientes.
  - Verde: el mismo comando, tres veces seguidas, salió con código 0 (4/4)
    en 1.374 s, 1.056 s y 0.919 s. `npm test` salió con código 0: backend
    24 suites y 90/90 en 3 proyectos (`unit`, `integration` y
    `concurrency`; las 86 anteriores y 4 de esta prueba); frontend 1 suite
    y 5/5. `npm run lint` y `npm run format:check` salieron con código 0.
    Jest aplicó las migraciones sobre `tickets_test` y respondió que no
    había pendientes. No se ejecutaron seed ni reset. Con el cobro retenido
    hasta ver el apartado: 30 compras de 1 general (15 web y 15 POS) sobre
    capacidad 5 dejan 5 `PENDING`, `available` 0 y cero boletos; al aprobar,
    5 responden 201 `CONFIRMED` con un boleto y el resto 409
    `INSUFFICIENT_CAPACITY`, «No hay cupo suficiente.», sin `stack`
    (RNF-1, RF-27). 30 mixtas de 1 general y 1 preferente (capacidades 5 y
    3, orden de tipos alternado, 15 por canal) terminan todas: 3 confirmadas
    con dos boletos, el resto 409; general queda en 2 y preferente en 0
    (RF-27). 30 `POST /web/purchases` con la clave `same-key-01` dejan una
    sola compra: 1 responde 201 `CONFIRMED` con un boleto y 29 responden
    409 `IDEMPOTENCY_IN_PROGRESS`, «Hay una compra en curso con esta
    clave.»; un solo cobro y `available` 29 (RF-31). 30 compras con
    capacidad 30, 15 web en `DECLINED` y 15 POS en `APPROVED`, pasan de 30
    `PENDING` con disponible 0 y cero boletos a 15 `CONFIRMED` con un boleto
    y 15 `REJECTED` con cero; `available` 15 y `available` más los boletos
    confirmados iguala la capacidad (RNF-2). El frontend sigue con mocks.
    No se inició T32 · 2026-12-09

## Fase 6 — Frontend real

- [x] **T32 — Cliente HTTP en `lib/api` y reenvío a la API**
  - RF: RF-28, RF-29, RF-36, RF-69
  - Prioridad: Obligatorio
  - Depende de: T7, T16, T29
  - Alcance: `rewrites` de Next.js con `BACKEND_URL` solo para las rutas
    públicas (sin `/api/pos/*`); `lib/api` pasa de mocks a `fetch` relativo
    a `/api` con las mismas firmas; una clave de idempotencia por intento
    (se conserva al reenviar el mismo intento y se renueva al reintentar
    tras un rechazo); errores de la API traducidos con `lib/texts.ts`; se
    retiran los mocks.
  - Verificación: Unitaria de frontend — `RF-28: la compra envía
    Idempotency-Key`, `RF-69: el reintento tras rechazo usa una clave
    nueva`, `RF-36: envía el token de pago`.
  - Hecho cuando: las pruebas pasan y, con `npm run dev`, la búsqueda muestra
    los viajes del seed.
  - Pruebas: `RF-28: la compra envía Idempotency-Key`, `RF-69: el reintento
    tras rechazo usa una clave nueva`, `RF-36: envía el token de pago`
  - Rojo: la primera ejecución salió con código 1 antes de llegar a `fetch`
    (`Response is not defined` en jsdom). Se sustituyó el doble por un objeto
    con `ok`, `status` y `text`. La segunda ejecución, todavía con los mocks,
    salió con código 1: 1 suite fallida y 3 pruebas fallidas. Las tres
    esperaban 1 llamada a `fetch` y recibieron 0, porque `createWebPurchase`
    no salía de la memoria del prototipo.
  - Verde: `npm test -w frontend -- --testPathPatterns api-client` salió con
    código 0 (3/3). `npm test` salió con código 0: backend 24 suites y 90/90;
    frontend 2 suites y 8/8 (las 5 de textos y estas 3). `npm run lint` y
    `npm run format:check` salieron con código 0. Jest respondió que no había
    migraciones pendientes en `tickets_test`. Con `npm run dev` ya en marcha,
    la búsqueda Mérida → Cancún del 2026-12-10 mostró los cinco viajes del
    seed (08:30, 11:00, 14:00, 16:00 «Agotado» y 23:30; General $650.00 y
    Preferente $950.00). Los orígenes fueron Campeche, Cancún y Mérida; los
    destinos de Mérida, Campeche y Cancún. `GET http://localhost:3000/api/origins`
    respondió 200 con el JSON del backend (`x-powered-by: Express`).
    `POST http://localhost:3000/api/pos/purchases` respondió 404 HTML de
    Next.js, sin llegar al backend. La compra de 1 general en el viaje de las
    08:30 (pasajero y contacto «Ana López», ana@gmail.com) dejó el formulario
    en «Enviando la compra…» y abrió `/purchases/DPUXKGA7` con «Compra
    confirmada» y el boleto «General · ANA LÓPEZ». La pantalla de compra ya
    no ofrece el resultado de demostración. `GET /api/purchases/DPUXKGA7` por
    el puerto 3000 respondió 200 `CONFIRMED`, canal `WEB`, correo
    `a***@gmail.com` y total 65000. El General de ese viaje quedó en 29. Esa
    compra quedó en la base de desarrollo `tickets`. No se inició T33 ·
    2026-12-09

- [x] **T33 — Pruebas de la página de búsqueda**
  - RF: RF-68, RF-50, RF-40
  - Prioridad: Obligatorio
  - Depende de: T32
  - Alcance: pruebas con React Testing Library y `lib/api` simulado en la
    prueba; ajustes mínimos si alguna falla.
  - Verificación: Unitaria de frontend — `RF-68: fecha mínima hoy`, `RF-50:
    destinos según el origen`, `RF-40: botón deshabilitado durante la
    búsqueda`.
  - Hecho cuando: las pruebas pasan (rojo demostrado según las convenciones).
  - Pruebas: `RF-68: fecha mínima hoy`, `RF-50: destinos según el origen`,
    `RF-40: botón deshabilitado durante la búsqueda`
  - Rojo: la primera ejecución, antes de instalar React Testing Library,
    salió con código 1 y 0 pruebas (`Cannot find module
    '@testing-library/react'`). Tras instalarla, `RF-50` falló porque el mock
    conservaba la llamada de `RF-68`; se aisló con `mockReset` y las tres
    pasaron sobre la pantalla ya existente. Según DEC-023 se rompió
    `app/page.tsx`: `min=""`, destinos fijos (Campeche, Cancún y Mérida) y
    se quitó `!searching` de `canSearch`. `npm test -w frontend --
    --testPathPatterns search-page --runInBand` salió con código 1: 3/3
    fallidas. `RF-68` esperaba `min` `2026-12-09` y recibió `""`. `RF-50`
    esperaba solo Campeche y Cancún para Mérida y recibió también Mérida.
    `RF-40` esperaba el botón deshabilitado durante «Buscando viajes…» y
    recibió `disabled` false. Se restauró la página; `git diff` de
    `src/frontend/app/page.tsx` quedó vacío.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 24 suites y 90/90; frontend 3 suites y 11/11 (5 de
    textos, 3 del cliente HTTP y estas 3). Jest respondió que no había
    migraciones pendientes en `tickets_test`. `npm run lint` y
    `npm run format:check` salieron con código 0. La pantalla no cambió.
    No se inició T34 · 2026-12-09

- [x] **T34 — Pruebas de la página de compra**
  - RF: RF-39, RF-61, RF-40
  - Prioridad: Obligatorio
  - Depende de: T32
  - Alcance: como T33, sobre la página de compra.
  - Verificación: Unitaria de frontend — `RF-39: no permite superar el
    máximo`, `RF-61: desglose y total`, `RF-40: no permite reenviar mientras
    carga`.
  - Hecho cuando: las pruebas pasan (rojo demostrado según las convenciones).
  - Pruebas: `RF-39: no permite superar el máximo`, `RF-61: desglose y
    total`, `RF-40: no permite reenviar mientras carga`
  - Rojo: la primera ejecución, sobre la pantalla ya existente, salió con
    código 0 (3/3). Según DEC-023 se rompió
    `app/trips/[tripId]/page.tsx`: `changeQuantity` aceptó la cantidad pedida
    sin el tope, se quitó el aviso del máximo, el «+» dejó de deshabilitarse
    al llegar al tope, el desglose no renderizó líneas y el total quedó en
    `formatPrice(0)`, y el envío dejó de mirar `submitLock` y `submitting`
    (el botón solo dependía de `!formComplete`). `npm test -w frontend --
    --testPathPatterns purchase-page --runInBand` salió con código 1: 3/3
    fallidas. `RF-39` esperaba cantidad `"10"` y recibió `"11"`. `RF-61` no
    encontró «General: $650.00 × 2 = $1,300.00» (la lista del desglose estaba
    vacía y el total seguía en «Total: $0.00»). `RF-40` esperaba el botón
    deshabilitado durante «Enviando la compra…» y recibió `disabled` false.
    Se restauró la página; la rotura no quedó en el archivo.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 24 suites y 90/90; frontend 4 suites y 14/14 (5 de
    textos, 3 del cliente HTTP, 3 de búsqueda y estas 3). Jest respondió que
    no había migraciones pendientes en `tickets_test`. `npm run lint` y
    `npm run format:check` salieron con código 0. La pantalla no cambió.
    No se inició T35 · 2026-12-09

- [x] **T35 — Pruebas del resultado: rechazo y errores**
  - RF: RF-42, RF-55, RF-69
  - Prioridad: Obligatorio
  - Depende de: T32
  - Alcance: como T33, sobre la pantalla de rechazo y los mensajes de error.
  - Verificación: Unitaria de frontend — `RF-42: mensaje en español por
    código (INSUFFICIENT_CAPACITY, TRIP_DEPARTED, VALIDATION_ERROR)`,
    `RF-55: rechazo como mensaje principal y folio secundario`, `RF-69:
    reintentar conserva los datos`.
  - Hecho cuando: las pruebas pasan (rojo demostrado según las convenciones).
  - Pruebas: `RF-42: mensaje en español por código (INSUFFICIENT_CAPACITY,
    TRIP_DEPARTED, VALIDATION_ERROR)`, `RF-55: rechazo como mensaje principal
    y folio secundario`, `RF-69: reintentar conserva los datos`
  - Rojo: la primera ejecución, sobre la pantalla ya existente, salió con
    código 0 (3/3). Según DEC-023 se rompió
    `app/trips/[tripId]/page.tsx`: `messageFrom` devolvió el código del error
    en lugar del mensaje en español; en el rechazo, el folio pasó a ser el
    encabezado, «El pago fue rechazado» quedó en un párrafo pequeño, se
    quitó «No se realizó ningún cobro y no se emitieron boletos.» y se
    mostraron los boletos de la respuesta (el botón «Intentar de nuevo»
    siguió); al reintentar se vaciaron cantidades, pasajeros y contacto.
    `npm test -w frontend -- --testPathPatterns purchase-result --runInBand`
    salió con código 1: 3/3 fallidas. `RF-42` esperaba «No hay cupo
    suficiente.» y recibió `INSUFFICIENT_CAPACITY` (no llegó a los otros dos
    códigos). `RF-55` esperaba el encabezado «El pago fue rechazado» y
    recibió «Folio de referencia para soporte: ECFE59NB». `RF-69` esperaba
    cantidad `"1"` y recibió `"0"`. Se restauró la página; la rotura no
    quedó en el archivo.
  - Verde: el mismo comando salió con código 0 (3/3). `npm test` salió con
    código 0: backend 24 suites y 90/90; frontend 5 suites y 17/17 (5 de
    textos, 3 del cliente HTTP, 3 de búsqueda, 3 de compra y estas 3). Jest
    respondió que no había migraciones pendientes en `tickets_test`.
    `npm run lint` y `npm run format:check` salieron con código 0. La
    pantalla no cambió. No se inició T36 · 2026-12-09

## Fase 7 — Ejecución completa, cajero y documentación

- [x] **T36 — Docker Compose completo**
  - RF: — (enunciado §4, constitución punto 1)
  - Prioridad: Obligatorio
  - Depende de: T30, T32
  - Alcance: Dockerfiles de backend y frontend (`BACKEND_URL` al construir);
    servicios `db`, `backend` (solo en `127.0.0.1:3001`; al arrancar migra,
    carga el seed si la base está vacía, barre *PENDING* y escucha) y
    `frontend` (`:3000`).
  - Verificación: Comando y Manual.
  - Hecho cuando: desde un clon limpio, `docker compose up --build` deja la
    búsqueda funcionando en `http://localhost:3000` con los datos del seed y
    `AGENTS.md` marca el comando como verificado.
  - Pruebas: verificación por comando y manual (sin RF; el plan no asigna
    prueba automatizada).
  - Rojo: no aplica una prueba con nombre de RF. Antes del cambio,
    `docker compose config --services` solo listaba `db`. La primera
    `docker compose up --build` salió con código 1: `next build` falló al
    typecheckear `test/unit/api-client.spec.ts` (el mock de `fetch` no
    coincide con el tipo del DOM).
  - Verde: se excluyó `test` del `tsconfig` de la app. `npm test` salió con
    código 0: backend 24 suites y 90/90; frontend 5 suites y 17/17.
    `npm run lint` y `npm run format:check` salieron con código 0. La
    segunda `docker compose up --build` construyó `venta-boletos-backend` y
    `venta-boletos-frontend` (Node v24.24.0 en la imagen) y sigue en primer
    plano, sin código de salida. `db` quedó healthy, el backend healthy en
    `127.0.0.1:3001` y el frontend en `:3000`. El arranque imprimió
    `No pending migrations to apply.` y «La base ya tiene datos; no se
    volvió a cargar el seed.», y después `Nest application successfully
    started`. El volumen `tickets-db` ya existía: no se borró para simular
    un clon vacío. En `http://localhost:3000`, Mérida → Cancún el
    2026-12-10 mostró cinco viajes del seed (08:30 con 29 generales,
    11:00, 14:00, 16:00 agotado y 23:30). `GET /api/origins` por el puerto
    3000 respondió 200 con Campeche, Cancún y Mérida. `POST
    /api/pos/purchases` en el 3000 respondió 404 de Next.js. `AGENTS.md`
    marca el comando como verificado. No se inició T37 · 2026-12-09

- [x] **T37 — Colección de Postman del cajero**
  - RF: RF-17, RF-67 (H3)
  - Prioridad: Importante
  - Depende de: T36
  - Alcance: `docs/postman/` con búsqueda, detalle, compra POS (clave de
    idempotencia generada por petición), reintento con la misma clave y
    consulta por folio, contra `127.0.0.1:3001/api`.
  - Verificación: Manual.
  - Hecho cuando: ejecutada en orden contra el stack de T36, la compra POS
    responde 201 con `channel: "POS"`, el reintento devuelve el mismo folio y
    la consulta lo encuentra.
  - Pruebas: verificación manual (el plan no asigna prueba automatizada a
    T37; RF-17 y RF-67 ya tienen integración en T22 y T27).
  - Rojo: no aplica una prueba con nombre de RF. Antes del cambio,
    `docs/postman/` no existía. La primera ejecución de
    `docs/postman/cashier.postman_collection.json` con Newman salió con
    código 1: el script de la búsqueda lanzó `Intl is not defined`, la fecha
    quedó vacía, `GET /trips` respondió 400 y las 14 aserciones fallaron. El
    script de la compra sí generó una clave (`9xslxW7YLZotjExT`).
  - Verde: la fecha quedó como el día siguiente en UTC−6, sin `Intl`.
    `npm test` salió con código 0: backend 24 suites y 90/90; frontend 5
    suites y 17/17. `npm run lint` y `npm run format:check` salieron con
    código 0. Contra el stack de T36 (`db` y `backend` healthy,
    `127.0.0.1:3001`), la ejecución manual de las cinco peticiones en orden
    salió con código 0: búsqueda Mérida → Cancún el 2026-12-10 respondió 200
    y eligió el viaje de las 08:30; el detalle respondió 200 y eligió
    General; `POST /pos/purchases` con clave `mbTXe8RMn5JM570m`, sin campo
    `channel`, respondió 201 `CONFIRMED` con `channel` `POS` y folio
    `3DV7MX7Z`; el reintento con la misma clave respondió 201 con ese mismo
    folio; `GET /purchases/3DV7MX7Z` respondió 200 y lo encontró con canal
    `POS`. No se repitió Newman después de quitar `Intl`. No se inició T38 ·
    2026-12-09

- [x] **T38 — README: secciones exigidas por el enunciado**
  - RF: — (entregable del enunciado)
  - Prioridad: Obligatorio
  - Depende de: T37
  - Alcance: modelo de datos, decisiones de arquitectura y diseño, supuestos,
    casos límite, riesgos técnicos y postergado, resumidos y enlazados a
    `docs/engineering-decisions.md`; ejecución local y pruebas con los
    comandos verificados.
  - Verificación: Manual.
  - Hecho cuando: el README contiene cada sección, solo documenta lo
    implementado y sus comandos coinciden con los verificados en `AGENTS.md`.
  - Pruebas: verificación manual (el plan no asigna prueba automatizada a
    T38; no hay RF).
  - Rojo: no aplica. No hay prueba con nombre de RF ni pantalla que romper.
    DEC-023 no corresponde: la tarea no pide una rotura deliberada.
  - Verde: el README (§1 a §8 y §11) incluye modelo de datos, decisiones de
    arquitectura y diseño, supuestos, casos límite, riesgos técnicos y
    consideraciones postergadas, con enlace a `docs/engineering-decisions.md`.
    La §11 describe el comportamiento ya implementado (cupo, idempotencia,
    pago simulado, barrido) y deja `npm run test:e2e` como previsto en T39,
    igual que `AGENTS.md`. Los comandos de instalación, base, desarrollo,
    migración, seed, reset, Compose, `npm test`, `npm run lint` y
    `npm run format:check` son los verificados en `AGENTS.md`; `test:e2e`
    sigue previsto. `npm test` salió con código 0: backend 24 suites y 90/90;
    frontend 5 suites y 17/17. `npm run lint` y `npm run format:check`
    salieron con código 0. No cambió la interfaz. No se inició T39 ·
    2026-12-09

## Fase 8 — Prueba extremo a extremo (única)

- [x] **T39 — E2E del flujo principal (Playwright)**
  - RF: RF-37, RF-38, RF-41, RF-43 (y RF-1, RF-12, RF-32 de extremo a extremo)
  - Prioridad: Obligatorio
  - Depende de: T36
  - Alcance: una sola prueba en `tests/e2e` contra la app real (frontend,
    API y base con el seed, pago en `approve`): buscar un viaje, comprar,
    ver el folio y consultarlo por folio. No se añaden más pruebas E2E.
  - Verificación: E2E. Rotura deliberada de un paso (p. ej. no mostrar el
    folio), confirmación de que la prueba falla y restauración.
  - Hecho cuando: `npm run test:e2e` pasa, la rotura deliberada queda
    registrada y `AGENTS.md` marca `test:e2e` como verificado.
  - Pruebas: `RF-1/RF-12/RF-32/RF-37/RF-38/RF-41/RF-43: busca un viaje, compra, ve el folio y lo consulta`
    (`tests/e2e/main-flow.spec.ts`). Playwright 1.65.2, un solo navegador
    (Chromium; la config no añade otros). Contra el stack de Compose en
    `http://localhost:3000`, con el pago en `approve`.
  - Rojo: el flujo ya existía. Tras ajustar selectores de la prueba (no de
    la app), `npm run test:e2e` salió con código 0 (1 passed, 4.9s). Rotura:
    se quitó el párrafo `Folio:` de
    `src/frontend/app/purchases/[folio]/page.tsx` y se reconstruyó solo
    `frontend` (`docker compose up -d --no-deps --build frontend`). La
    prueba salió con código 1: llegó a «Compra confirmada», viaje Mérida →
    Cancún (10 dic 2026, 08:30), contacto CONTACTO E2E, total $650.00 y
    boleto «General · ANA E2E», y falló porque no encontró `Folio:` (timeout
    5000ms en `expect(folioLine).toBeVisible()`). Se restauró ese párrafo
    (el diff de la página quedó vacío) y se volvió a construir `frontend`.
    `db` y `backend` no se detuvieron.
  - Verde: `npm run test:e2e` salió con código 0 (1 passed, 5.3s). `npm test`
    salió con código 0: backend 24 suites y 90/90; frontend 5 suites y
    17/17. `npm run lint` y `npm run format:check` salieron con código 0.
    `AGENTS.md` marca `test:e2e` como verificado. No se inició otra tarea ·
    2026-12-09
