# Decisiones de ingeniería

Este documento explica qué se decidió, por qué y con qué alternativas, y
dónde está cada decisión en el código y en las pruebas. El `README.md` lo
resume; aquí está el detalle.

**Cómo leerlo.** Las secciones 2 a 4 dan la visión de conjunto con diagramas.
La sección 5 es el índice de decisiones y la 6 las desarrolla. Los riesgos y lo
postergado están al final.

**Estados.** *Aprobada*: aceptada, sin implementar. *Implementada*: está en el
código. *Validada*: además la respalda una prueba o una verificación por
comando. *Reemplazada*: sustituida por otra decisión.

**Convenciones.** Los requisitos (RF, RNF) están en
`specs/001-venta-boletos/spec.md` y su evidencia en
`specs/001-venta-boletos/validation.md`. Las rutas de código del backend son
relativas a `src/backend/src/`; las de pruebas del backend, a
`src/backend/test/`.

## 1. Contexto

Servicio de venta de boletos para viajes con cupo limitado. Vende por dos
canales a la vez: un cliente web de autoservicio y un punto de venta operado
por un cajero. Cubre base de datos, API y cliente web; el pago externo se
simula. El riesgo central es la **sobreventa**: dos canales compitiendo por los
mismos lugares. Casi todas las decisiones de la sección 6 giran alrededor de
eso, de los cobros duplicados y de qué pasa cuando el pago falla.

Los principios generales están en `docs/constitution.md`.

## 2. Arquitectura

```mermaid
flowchart LR
    nav["Navegador"] -->|"localhost:3000"| next["Next.js<br/>páginas de cliente"]
    next -->|"reenvía solo las rutas públicas de /api"| api["NestJS<br/>:3001 /api"]
    cajero["Cajero<br/>colección de Postman"] -->|"127.0.0.1:3001"| api
    api -->|"Prisma"| db[("PostgreSQL 17")]
    api -->|"interfaz PaymentGateway"| pay["SimulatedPaymentGateway"]
```

- **Backend NestJS** con tres módulos: `catalog` (lugares y viajes),
  `purchases` (compra, consulta y barrido) y `payments` (pasarela). Los
  controladores validan y delegan; la lógica está en los servicios. Solo el
  backend toca la base, siempre con Prisma.
- **Cliente Next.js.** Las páginas llaman a `/api` desde el navegador y Next.js
  reenvía esas rutas al backend, sin CORS (DEC-022). No reenvía `/api/pos/*`.
- **Punto de venta** sin interfaz: el cajero se simula con
  `docs/postman/cashier.postman_collection.json`, contra el backend publicado
  solo en `127.0.0.1` (DEC-003).
- **PostgreSQL** es la fuente de verdad del cupo: las restricciones `CHECK` y
  una actualización condicional impiden la sobreventa (DEC-016).

## 3. Modelo de datos

Esquema en `src/database/schema.prisma`. Migraciones en
`src/database/migrations`: `20261209182838_init` crea las tablas y
`20261209185327_check_constraints` añade a mano los `CHECK`, que Prisma no
declara. Las justificaciones están en DEC-017.

```mermaid
erDiagram
    Location ||--o{ Trip : "origen"
    Location ||--o{ Trip : "destino"
    Trip ||--|{ TicketType : "tiene"
    Trip ||--o{ Purchase : "recibe"
    Purchase ||--|{ PurchaseItem : "detalle"
    TicketType ||--o{ PurchaseItem : "se vende en"
    Purchase ||--o{ Ticket : "emite al confirmar"
    TicketType ||--o{ Ticket : "es de tipo"
    Location {
        uuid id PK
        string name UK
        string timezone "IANA"
    }
    Trip {
        uuid id PK
        uuid originId FK
        uuid destinationId FK
        timestamptz departureAt
        int maxTicketsPerPurchase "defecto 10"
    }
    TicketType {
        uuid id PK
        uuid tripId FK
        string name "único por viaje"
        int priceCents
        int capacity
        int available "contador de cupo"
    }
    Purchase {
        uuid id PK
        char8 folio UK
        uuid tripId FK
        enum channel "WEB o POS"
        enum status "PENDING, CONFIRMED o REJECTED"
        string idempotencyKey "único junto con channel"
        string requestHash "huella de la solicitud"
        string contactName
        string contactEmail
        int totalCents
        timestamptz createdAt
        timestamptz updatedAt
    }
    PurchaseItem {
        uuid purchaseId PK, FK
        uuid ticketTypeId PK, FK
        int quantity
        int unitPriceCents "precio cobrado"
    }
    Ticket {
        uuid id PK
        uuid purchaseId FK
        uuid ticketTypeId FK
        string passengerName
    }
```

Lo que la base garantiza por sí misma:

| Restricción | Para qué |
| --- | --- |
| `available >= 0` y `available <= capacity` | Red de seguridad contra la sobreventa, aunque falle el código (DEC-016) |
| `priceCents`, `capacity`, `quantity`, `maxTicketsPerPurchase` mayores que 0 | Evitar catálogos y compras sin sentido |
| `originId <> destinationId` | Un viaje no puede salir y llegar al mismo lugar |
| `folio` único | Un folio identifica una sola compra (DEC-008) |
| (`channel`, `idempotencyKey`) único | Como máximo una compra por clave y canal, aun con solicitudes simultáneas (DEC-007) |
| Clave primaria (`purchaseId`, `ticketTypeId`) | Un tipo aparece una sola vez por compra (RF-64) |

Índices de apoyo: viajes por origen, destino y salida (búsqueda); compras por
estado y fecha de creación (barrido); boletos por compra (consulta).

Dos reglas **no** las impone la base: que solo las compras confirmadas tengan
boletos (lo garantiza el servicio de compra) y el valor por defecto de los
`id` (lo asigna Prisma Client, no PostgreSQL).

El seed (`src/database/seed.ts`) carga Mérida y Campeche (`America/Merida`) y
Cancún (`America/Cancun`), viajes de los siete días siguientes con fechas
relativas al momento de carga, un viaje agotado con sus compras confirmadas,
uno que sale en dos horas y uno que ya salió. Solo carga si las tablas de
negocio están vacías.

## 4. Flujos críticos

### 4.1 Registro de una compra

La compra se divide en dos transacciones cortas con el cobro en medio, fuera de
toda transacción. Así ninguna compra espera a la pasarela de otra (DEC-014,
DEC-016).

```mermaid
sequenceDiagram
    autonumber
    participant C as Cliente web o cajero
    participant K as Controlador del canal
    participant S as Servicio de compra
    participant DB as PostgreSQL
    participant P as Pasarela
    C->>K: POST /api/web/purchases o /api/pos/purchases con Idempotency-Key
    K->>K: Valida y normaliza el cuerpo y fija el canal por la ruta
    K->>S: create(canal, clave, datos)
    S->>DB: Busca la compra por canal y clave
    Note over S,DB: Si existe, responde según la sección 4.3
    S->>DB: Comprueba viaje, salida, tipos del viaje y máximo
    rect rgb(235, 245, 255)
    Note over S,DB: Transacción 1, milisegundos
    S->>DB: UPDATE available = available - n WHERE available >= n, por tipo y en orden de id
    alt Algún tipo no alcanza
        S-->>C: 409 INSUFFICIENT_CAPACITY, sin compra ni cobro
    else Todos alcanzan
        S->>DB: INSERT compra PENDING con folio, clave, huella y detalle
    end
    end
    S->>P: charge(total, MXN, folio, clave, token) con tiempo límite
    rect rgb(235, 245, 255)
    Note over S,DB: Transacción 2, solo si sigue PENDING
    alt Pago aprobado
        S->>DB: CONFIRMED y un boleto por pasajero
        S-->>C: 201 CONFIRMED con boletos
    else Rechazo, error o tiempo agotado
        S->>DB: REJECTED y devuelve los lugares
        S-->>C: 201 REJECTED sin boletos
    end
    end
```

### 4.2 Estados de la compra

`PENDING` es interno: la consulta por folio lo trata como inexistente (404).
Hacia fuera, una compra solo está confirmada o rechazada (DEC-004).

```mermaid
stateDiagram-v2
    [*] --> PENDING: transacción 1, cupo descontado
    PENDING --> CONFIRMED: pago aprobado
    PENDING --> REJECTED: rechazo, error o tiempo límite
    PENDING --> [*]: barrido al arrancar, se borra y devuelve lugares
    CONFIRMED --> [*]
    REJECTED --> [*]
```

La falta de cupo, un viaje ya salido o un dato inválido no crean compra: no
hubo intento de cobro.

### 4.3 Idempotencia

Cada solicitud trae una clave `Idempotency-Key`. La huella es un SHA-256 de los
datos normalizados (viaje, contacto, cantidades por tipo, pasajeros y huella del
token) (DEC-007).

```mermaid
flowchart TD
    A["Solicitud con canal y clave"] --> B{"¿Hay una compra con ese canal y esa clave?"}
    B -->|"no"| N["Se procesa como compra nueva"]
    B -->|"sí, PENDING"| C["409 IDEMPOTENCY_IN_PROGRESS"]
    B -->|"sí, CONFIRMED o REJECTED"| D{"¿Misma huella?"}
    D -->|"sí"| E["201 con la compra original, sin cobrar ni descontar"]
    D -->|"no"| F["409 IDEMPOTENCY_KEY_REUSED"]
    N --> G{"¿La clave choca con la restricción única al insertar?"}
    G -->|"sí: otra solicitud ganó"| B
    G -->|"no"| H["Sigue el flujo de la sección 4.1"]
```

Los errores sin registro, como el cupo insuficiente, no ligan la clave: el
reintento con la misma clave se procesa como compra nueva (RF-53).

### 4.4 Por qué no hay sobreventa

PostgreSQL, en su aislamiento por defecto (`READ COMMITTED`), bloquea la fila
que actualiza. Una segunda actualización sobre la misma fila espera y, al
continuar, **vuelve a evaluar** la condición con el valor ya confirmado.

```mermaid
sequenceDiagram
    participant W as Compra web
    participant DB as PostgreSQL
    participant P as Compra del cajero
    Note over DB: available = 1
    W->>DB: UPDATE ... WHERE available >= 1
    DB-->>W: 1 fila, la fila queda bloqueada
    P->>DB: UPDATE ... WHERE available >= 1
    Note over P,DB: Espera el bloqueo
    W->>DB: INSERT PENDING y COMMIT
    DB-->>P: Reevalúa con available = 0, 0 filas
    P->>P: ROLLBACK y 409 INSUFFICIENT_CAPACITY
```

La espera dura lo que la transacción 1 (milisegundos), nunca lo que el cobro.
En compras mixtas los tipos se actualizan en orden de id, así que dos compras
no pueden bloquearse mutuamente. La prueba de concurrencia lo demuestra con 30
compras simultáneas repartidas entre ambos canales.

## 5. Índice de decisiones

| ID | Decisión | Estado |
| --- | --- | --- |
| DEC-001 | Stack y estructura del repositorio | Implementada |
| DEC-002 | Integridad del cupo y atomicidad de la compra | Validada |
| DEC-003 | Un controlador por canal sobre un único servicio de compra | Validada |
| DEC-004 | Estados de la compra y rechazos | Validada |
| DEC-005 | Tipos de boleto como alcance obligatorio | Validada |
| DEC-006 | Máximo de boletos por compra como dato del viaje | Validada |
| DEC-007 | Clave de idempotencia obligatoria | Validada |
| DEC-008 | Datos del comprador y protección de la consulta por folio | Validada |
| DEC-009 | Fechas y horas en la zona horaria del origen | Validada |
| DEC-010 | Pago simulado con datos de prueba | Reemplazada por DEC-018 |
| DEC-011 | Listas dependientes de origen y destino; búsqueda sin resultados | Validada |
| DEC-012 | Módulo central de textos, sin librería de i18n | Validada |
| DEC-013 | Código de error estable en el cuerpo de error | Validada |
| DEC-014 | Lugares ocupados durante el cobro | Validada |
| DEC-015 | Falla técnica del proveedor tratada como rechazo | Validada |
| DEC-016 | Apartado por actualización condicional y compra interna `PENDING` | Validada |
| DEC-017 | Modelo de datos | Validada |
| DEC-018 | Pasarela de pago reemplazable con modo simulado | Validada |
| DEC-019 | Contratos de la API | Validada |
| DEC-020 | Parámetros operativos de la compra | Validada |
| DEC-021 | Estrategia de pruebas | Validada |
| DEC-022 | Estructura, herramientas y ejecución local | Validada, salvo el arranque con volumen vacío |
| DEC-023 | Rojo por rotura deliberada cuando el comportamiento ya existe | Implementada |

Todas se aprobaron entre el 2026-12-08 y el 2026-12-09 y se implementaron en
las tareas T1 a T39 de `specs/001-venta-boletos/tasks.md`.

## 6. Decisiones

### DEC-001: Stack y estructura del repositorio

**Estado:** Implementada. **Requisitos:** enunciado §3 (tres capas).

**Contexto.** El enunciado deja el stack a elección.

**Decisión.** TypeScript `strict` en todas las capas. Next.js con React y
Tailwind CSS en el cliente, NestJS en la API, Prisma sobre PostgreSQL en los
datos y Docker para el entorno local. Código en
`src/{backend,frontend,database}`. Las pruebas viven dentro de cada paquete
(`src/backend/test/{unit,integration,concurrency}`, `src/frontend/test/unit`)
y la única E2E en `tests/e2e`. Código en inglés; textos de usuario y
documentación en español.

**Por qué.** Un solo lenguaje en todas las capas, y PostgreSQL da las
transacciones y restricciones que necesita el cupo (DEC-002).

**Alternativas descartadas.**
- Pruebas en `tests/` en la raíz: se ven juntas, pero exigen una configuración
  de Jest con varios proyectos y alias hacia `src/`.

**Consecuencias.** Cada paquete tiene su `tsconfig.json` (sobre un
`tsconfig.base.json` común) y su configuración de Jest; `npm test` en la raíz
ejecuta ambas. La prueba de concurrencia no está a la vista en la raíz; el
README indica dónde está.

### DEC-002: Integridad del cupo y atomicidad de la compra

**Estado:** Validada. **Requisitos:** RNF-1, RNF-2; enunciado §2 y §3.4.

**Contexto.** Dos canales venden sobre el mismo cupo a la vez.

**Decisión.** La base de datos es la fuente de verdad del cupo. Nunca se vende
por encima de la capacidad de un tipo de boleto ni, por tanto, del viaje.
Compra, boletos y descuento de cupo se confirman o revierten juntos; un pago
fallido no deja boletos. El folio es único por restricción de la base. La
técnica concreta está en DEC-016.

**Por qué.** La sobreventa invalida el dominio.

**Evidencia.** `concurrency/concurrent-purchases.spec.ts`: 30 compras
simultáneas por ambos canales sobre capacidad 5 dejan exactamente 5
confirmadas y `available` en 0 (RNF-1). Con 15 cobros rechazados y 15
aprobados, `available` más boletos confirmados iguala la capacidad (RNF-2).

### DEC-003: Un controlador por canal sobre un único servicio de compra

**Estado:** Validada. **Requisitos:** RF-17, RF-67; enunciado §2.

**Contexto.** Los dos canales venden sobre el mismo cupo. En producción suelen
tener contratos distintos (autenticación del cajero, forma de pago, corte de
caja); en esta prueba todavía no difieren.

**Decisión.** Cada canal tiene su controlador (`POST /web/purchases` y
`POST /pos/purchases`). Ambos validan y delegan en el **mismo** servicio, el
único lugar donde se descuenta cupo. El canal lo fija la ruta, no un campo del
cuerpo. El punto de venta no tiene interfaz: el cajero se simula con una
colección de Postman.

**Por qué.** Es el patrón habitual (entradas por canal, núcleo compartido). La
protección del cupo se implementa y se prueba una sola vez, y lo propio del
cajero (JWT, efectivo) se añadiría en su controlador sin tocar el servicio.

**Alternativas descartadas.**
- Un solo endpoint con el canal en el cuerpo: mezcla los canales y obliga a
  separarlos cuando sus contratos diverjan.
- Lógica de compra por canal: duplicaría el descuento de cupo y el riesgo de
  sobreventa.

**Riesgos.** Sin autenticación, cualquiera que alcance el endpoint del cajero
puede usarlo, así que el canal registrado no es confiable. Mitigación parcial
(DEC-022): el cliente web no reenvía `/api/pos/*` y en Docker el backend solo
se publica en `127.0.0.1`.

**Implementación y evidencia.** `purchases/web-purchases.controller.ts` y
`purchases/pos-purchases.controller.ts`. `integration/confirmed-purchase.spec.ts`
(RF-17: el canal sale de la ruta aunque el cuerpo diga otro).
Colección `docs/postman/cashier.postman_collection.json`, ejecutada con Newman
contra `127.0.0.1:3001`.

### DEC-004: Estados de la compra y rechazos

**Estado:** Validada. **Requisitos:** RF-12, RF-23 a RF-26, RF-32, RF-33,
RF-54, RF-55; RNF-2.

**Contexto.** El enunciado pide consultar el estado de una compra por folio y
que el cobro pase por un proveedor externo que puede fallar.

**Decisión.** Hacia fuera, una compra registrada solo está *confirmada* (con
boletos y lugares descontados) o *rechazada* (pago no aprobado: con folio, sin
boletos y con los lugares devueltos). La falta de cupo, un viaje ya salido o un
dato inválido responden con error y no registran compra; sin cupo no se cobra.
La compra es todo o nada. Un pago rechazado responde **201 con la compra**, no
con un cuerpo de error, porque es un resultado de negocio. La interfaz destaca que no hubo cobro, deja el folio como
referencia para soporte y permite reintentar conservando los datos.

DEC-016 añade un estado interno `PENDING` mientras se cobra, nunca visible.

**Por qué.** Una compra existe cuando hubo intento de cobro, como en un checkout
real; la falta de inventario antes de cobrar no crea pedido.

**Alternativas descartadas.**
- Solo *confirmada*: el estado casi no informa y no queda rastro de los
  intentos de cobro.
- Reserva previa con expiración: más estados y procesos que el pago simulado no
  justifica.
- Registrar la falta de cupo como *rechazada*: mezcla causas y genera folios
  sin intento de cobro.
- Venta parcial: complica el monto cobrado y qué pasajeros quedan fuera.

**Riesgos.** La demanda no atendida por falta de cupo no queda registrada.

**Evidencia.** `integration/payment-rejected.spec.ts` (RF-26, RF-54),
`integration/purchase-rejections.spec.ts` (RF-23),
`integration/insufficient-capacity.spec.ts` (RF-24, RF-25),
`src/frontend/test/unit/purchase-result.spec.tsx` (RF-55).

### DEC-005: Tipos de boleto como alcance obligatorio

**Estado:** Validada. **Requisitos:** RF-4, RF-5, RF-8, RF-9, RF-11, RF-15,
RF-24, RF-27; enunciado §3.4.

**Contexto.** El enunciado pide contemplar varios tipos de boleto por viaje y
deja su implementación como deseable.

**Decisión.** Se implementa y sus RF son obligatorios por decisión del
desarrollador. Todo viaje tiene al menos un tipo; su capacidad es la suma de la
de sus tipos. Una compra puede mezclar tipos del mismo viaje y el todo o nada
aplica a la combinación completa. El total es la suma de precio por cantidad.

**Por qué.** Con la capacidad como suma, basta con proteger el cupo de cada
tipo para proteger el del viaje; un solo tipo es un caso particular.

**Alternativas descartadas.**
- Dejarlos como deseables: señalaría como recortable algo que se compromete.
- Capacidad del viaje independiente de la de sus tipos: dos límites que vigilar
  y configuraciones inconsistentes.
- Un solo tipo por compra: un grupo necesitaría dos folios y dos cobros.

**Evidencia.** `integration/confirmed-purchase.spec.ts` (RF-11: compra mixta),
`integration/insufficient-capacity.spec.ts` (RF-24: mixta con un tipo sin
cupo), `concurrency/concurrent-purchases.spec.ts` (RF-27: mixtas simultáneas
sin interbloqueo), `integration/trip-summary.spec.ts` (RF-9: agotado solo si
ningún tipo tiene lugares).

### DEC-006: Máximo de boletos por compra como dato del viaje

**Estado:** Validada. **Requisitos:** RF-6, RF-10, RF-21, RF-39.

**Contexto.** Hay que limitar cuántos boletos se piden en una compra (un nombre
por boleto, acaparamiento).

**Decisión.** Cada viaje define su máximo (`maxTicketsPerPurchase`, 10 por
defecto). Se aplica al total de la compra, sumando tipos, igual en ambos
canales. La API lo devuelve en el detalle del viaje.

**Por qué.** En la venta real es una regla de negocio y se fija por evento o
viaje.

**Alternativas descartadas.**
- Variable de entorno global: trata una regla de negocio como configuración,
  exige reiniciar y el frontend no la conoce.
- Tabla de configuración global: una tabla genérica sin panel para editarla.
- Sin máximo: permitiría pedir cientos de boletos.

**Riesgos.** Sin panel de administración solo se cambia por seed o SQL.

**Evidencia.** `integration/purchase-rejections.spec.ts` (RF-21),
`integration/seed.spec.ts` (RF-10), `src/frontend/test/unit/purchase-page.spec.tsx`
(RF-39).

### DEC-007: Clave de idempotencia obligatoria

**Estado:** Validada. **Requisitos:** RF-28 a RF-31, RF-46, RF-51 a RF-53,
RF-67, RF-70.

**Contexto.** Un doble clic o un reintento tras un *timeout* puede duplicar
compra, cobro y descuento de cupo, en ambos canales.

**Decisión.** Toda compra exige `Idempotency-Key` (8 a 64 caracteres: letras,
dígitos, `-` y `_`). El flujo está en la sección 4.3. Precisiones:
- "Mismos datos" son viaje, contacto, cantidad por tipo, pasajeros y token de
  pago. Del token solo se guarda una huella no reversible.
- La huella se calcula sobre los datos normalizados, descartando tipos con
  cantidad 0 y ordenando los demás por id; el orden de los pasajeros sí cuenta.
  En la duda se considera "distinto": un conflicto falso solo obliga a usar otra
  clave, pero un "igual" falso devolvería una compra ajena.
- La clave solo queda ligada cuando se registra una compra; tras un error sin
  registro, el reintento es una compra nueva. Mientras la compra se cobra, la
  clave queda reservada (409 `IDEMPOTENCY_IN_PROGRESS`).
- Las claves son independientes por canal, como la separación por cliente de
  Stripe y del borrador de la IETF; sin autenticación, el canal es la única
  identidad de quien llama.
- El cliente web conserva la clave del intento abierto y la cambia cuando la
  compra termina; un reintento tras un rechazo usa clave nueva.

**Por qué.** Un cobro doble es tan grave como una sobreventa, y este es el
patrón estándar de las pasarelas de pago.

**Alternativas descartadas.**
- Solo desactivar el botón: no cubre reintentos ni al cajero.
- Detección heurística (mismo correo y viaje en un intervalo): frágil y bloquea
  compras legítimas.
- Comparar sin el token, o no comparar: el desarrollador prefirió la
  comparación completa.
- Guardar también los errores: un reintento nunca podría tener éxito aunque se
  liberara cupo.
- Clave única en todo el sistema: mezcla clientes en un mismo espacio de claves.

**Riesgos.** Las claves no caducan (postergado).

**Implementación y evidencia.** `purchases/idempotency-key.pipe.ts`,
`purchases/request-hash.ts`, `src/frontend/lib/api.ts`.
`unit/request-hash.spec.ts` (RF-46, RF-51),
`integration/purchase-idempotency.spec.ts` (RF-29, RF-30, RF-67),
`integration/purchase-idempotency-reservation.spec.ts` (RF-31, RF-53, RF-70),
`concurrency/concurrent-purchases.spec.ts` (30 solicitudes simultáneas con la
misma clave dejan una sola compra y un solo cobro),
`src/frontend/test/unit/api-client.spec.ts` (RF-28, RF-69).

### DEC-008: Datos del comprador y protección de la consulta por folio

**Estado:** Validada. **Requisitos:** RF-13, RF-14, RF-18, RF-19, RF-32, RF-33,
RF-60, RF-62, RF-65, RF-66; RNF-4.

**Contexto.** Sin autenticación, cualquiera que conozca un folio puede
consultar la compra.

**Decisión.**
- Cada compra guarda nombre y correo de contacto, y cada boleto el nombre de su
  pasajero.
- El folio tiene 8 caracteres al azar en mayúsculas, de un alfabeto de 31 sin
  ambiguos (`0`, `O`, `1`, `I`, `L`). La consulta ignora mayúsculas y espacios
  exteriores.
- La consulta muestra el correo enmascarado (`s***@gmail.com`).
- Normalización: los nombres se guardan recortados, con un solo espacio
  interno, en Unicode NFC y en mayúsculas con acentos, como en los boletos de
  transporte. El correo, recortado y en minúsculas.

**Por qué.** Con datos personales, el folio no debe poder adivinarse y la
consulta pública debe exponer lo mínimo.

**Alternativas descartadas.**
- Sin datos personales: poco realista para un boleto de viaje.
- Solo contacto, sin nombre por boleto: menos fiel al dominio.
- Folio secuencial: permitiría enumerar compras ajenas.
- UUID como folio: imposible de adivinar, pero también de dictar o teclear.
- Capitalizar nombres: rompe "McDonald" o "de la Cruz".

**Riesgos.** El folio es la única protección y los nombres de pasajeros son
visibles para quien lo conozca. Hay 31⁸ ≈ 853 mil millones de folios, así que
adivinar uno es impráctico, pero probar folios en masa es posible mientras no
se limite la frecuencia de peticiones (postergado). RNF-4 describe este riesgo
aceptado y no tiene prueba propia.

**Implementación y evidencia.** `purchases/folio.ts`,
`purchases/mask-email.ts`, `purchases/normalize-name.ts`,
`purchases/normalize-email.ts`. `unit/purchase-utilities.spec.ts` (RF-13,
RF-60, RF-62), `unit/normalize-contact.spec.ts` (RF-65),
`integration/purchase-lookup.spec.ts` (RF-32, RF-33, RF-60, RF-62),
`integration/purchase-validation.spec.ts` (RF-18, RF-19, RF-65, RF-66).

### DEC-009: Fechas y horas en la zona horaria del origen

**Estado:** Validada. **Requisitos:** RF-1, RF-3, RF-6, RF-23.

**Contexto.** El filtro por fecha cubre un día completo, y qué es "un día"
depende de la zona horaria.

**Decisión.** La fecha de búsqueda y la hora de salida se expresan en la hora
local del origen. "La salida ya pasó" compara instantes absolutos.

**Por qué.** Así se publican los horarios en el transporte real.

**Alternativas descartadas.**
- Zona del servidor o de quien compra: un viaje nocturno podría aparecer en
  otro día.

**Implementación.** `GET /trips` acota el día con `AT TIME ZONE` de la zona del
origen dentro de PostgreSQL y excluye lo ya salido con `departureAt > now()`.
La hora se devuelve en ISO 8601 con el desfase del origen, calculado con `Intl`
(`catalog/catalog.service.ts`).

**Riesgos.** Las conversiones de zona horaria son delicadas cerca de la
medianoche.

**Evidencia.** `integration/trip-search.spec.ts` (RF-1: un viaje a las 23:30 de
Mérida, que son las 00:30 en Cancún, cae en el día de Mérida; RF-3),
`integration/trip-summary.spec.ts` y `integration/trip-detail.spec.ts` (RF-6:
Mérida `-06:00`, Cancún `-05:00`), `integration/purchase-rejections.spec.ts`
(RF-23).

### DEC-010: Pago simulado con datos de prueba

**Estado:** Reemplazada por DEC-018.

Proponía que ciertos valores del dato de pago provocaran el rechazo, como las
tarjetas de prueba de las pasarelas. Se reemplazó por un modo global
configurable para acotar el alcance de la simulación.

### DEC-011: Listas dependientes de origen y destino; búsqueda sin resultados

**Estado:** Validada. **Requisitos:** RF-2, RF-7, RF-34, RF-47 a RF-50.

**Contexto.** Los tres filtros son obligatorios y el usuario necesita saber qué
orígenes y destinos existen.

**Decisión.** La interfaz elige el origen de una lista y los destinos se
reducen a los de ese origen. Solo aparecen lugares con al menos un viaje que no
ha salido, aunque esté agotado. Una búsqueda válida sin coincidencias, incluso
con un lugar inexistente, devuelve lista vacía; el 404 se reserva para recursos
pedidos por identificador.

**Por qué.** Es el patrón de las líneas de autobús y la convención REST para
búsquedas sobre una colección.

**Alternativas descartadas.**
- Texto libre: un error de dedo deja la búsqueda vacía sin explicación.
- Dos listas independientes: permiten combinaciones sin ruta.
- 404 para una búsqueda sin resultados: semánticamente incorrecto.
- 400 o 422 para un lugar fuera del catálogo: más preciso, pero añade una regla
  y un caso borde (lugar real sin viajes futuros).

**Riesgos.** Un cliente de la API que escriba mal un lugar recibe una lista
vacía sin indicación del error.

**Evidencia.** `integration/origins-destinations.spec.ts` (RF-47, RF-48),
`integration/trip-search.spec.ts` (RF-49),
`src/frontend/test/unit/search-page.spec.tsx` (RF-50).

### DEC-012: Módulo central de textos, sin librería de i18n

**Estado:** Validada. **Requisitos:** RNF-3, RF-42.

**Decisión.** Todos los textos de la interfaz viven en un único módulo en
español (`src/frontend/lib/texts.ts`) que importan los componentes. No se añade
librería de i18n.

**Por qué.** Centraliza los textos sin dependencias y deja la migración a i18n
como un cambio mecánico.

**Alternativas descartadas.**
- Librería de i18n desde ahora: dependencia y configuración para un solo
  idioma, sin RF que la pida.
- Textos en cada componente: dispersos y difíciles de migrar.

**Evidencia.** `src/frontend/test/unit/texts.spec.ts` (RNF-3, RF-42).

### DEC-013: Código de error estable en el cuerpo de error

**Estado:** Validada. **Requisitos:** RF-35, RF-42.

**Contexto.** La interfaz debe distinguir la causa de un rechazo y mostrarla con
su propio texto.

**Decisión.** Todo error responde
`{ "error": { "code", "message", "details"? } }`: un código estable en inglés
(`INSUFFICIENT_CAPACITY`, `TRIP_DEPARTED`…) y un mensaje en español, sin trazas
internas. Un error inesperado responde 500 `INTERNAL_ERROR`.

**Por qué.** El código es un identificador (inglés, según la constitución) y el
mensaje es para personas (español); es el patrón de las APIs públicas.

**Alternativas descartadas.**
- Solo el mensaje: la interfaz tendría que comparar textos.

**Implementación.** Catálogo en `common/error-catalog.ts`, `DomainError` y un
filtro global (`common/http-exception.filter.ts`). Se añadió `NOT_FOUND` para
rutas inexistentes, que el plan no enumeraba. El frontend traduce los códigos
con su copia del catálogo en `lib/texts.ts`.

**Riesgos.** El catálogo está repetido en la API y en el cliente y debe
mantenerse sincronizado.

**Evidencia.** `unit/http-errors.spec.ts` e `integration/http-errors.spec.ts`
(RF-35: 500 sin traza, cuerpo uniforme). Cada endpoint comprueba sus propios
códigos en su prueba de integración.
`src/frontend/test/unit/purchase-result.spec.tsx` (RF-42: mensaje en español
por código).

### DEC-014: Lugares ocupados durante el cobro

**Estado:** Validada. **Requisitos:** RF-23, RF-25, RF-27, RF-56, RF-57;
RNF-1.

**Contexto.** Dos compras pueden competir por los últimos lugares mientras una
se cobra. Leer la disponibilidad y luego cobrar deja una carrera en la que
ambas leen "queda 1" y ambas confirman.

**Decisión.** Antes de cobrar, la compra ocupa sus lugares de forma que solo
ella pueda tomarlos. Mientras se cobra cuentan como ocupados; las demás se
rechazan por cupo, sin cobro. Si el pago no se aprueba, se liberan de
inmediato. La hora de salida se comprueba al recibir la compra: una compra
aceptada a tiempo se completa aunque la salida pase durante el cobro.

**Por qué.** Nunca se cobra sin lugar y nadie espera la operación de otro; es
como apartar inventario durante un checkout real.

**Alternativas descartadas.**
- Que la otra compra espere el fin del cobro: forma filas detrás de una llamada
  externa y mantiene un bloqueo durante ella.
- Cobrar primero y devolver si no hay lugar: viola RF-25.
- Volver a comprobar la salida tras cobrar: podría rechazar una compra ya
  cobrada.

**Consecuencias y riesgos.** Una compra puede rechazarse por un lugar que acaba
liberándose; puede reintentar con la misma clave (RF-53). Esa ventana crece con
la latencia de la pasarela.

**Evidencia.** `integration/insufficient-capacity.spec.ts` (RF-56: con una
compra web en cobro, la del cajero por el mismo lugar recibe 409 sin cobro),
`integration/payment-rejected.spec.ts` (RF-57: lugares devueltos al rechazar).

### DEC-015: Falla técnica del proveedor tratada como rechazo

**Estado:** Validada. **Requisitos:** RF-45, RF-57 a RF-59.

**Contexto.** Una pasarela real puede no responder o devolver un error; un
*timeout* a mitad del cobro es ambiguo (el cargo pudo hacerse).

**Decisión.** Si el proveedor falla o no responde dentro del tiempo límite, la
compra queda *rechazada*, sin boletos, y se liberan sus lugares. Una aprobación
que llegue tarde ya no la confirma.

**Por qué.** Nunca hay boletos sin cobro aprobado ni lugares retenidos
indefinidamente, sin añadir estados.

**Alternativas descartadas.**
- Solo documentarlo: no demuestra robustez ante el error.
- Error sin registrar compra: contradice DEC-004 (hubo intento de cobro) y no
  deja rastro para conciliar.
- Estado "pendiente de verificación" con conciliación: es lo correcto en
  producción, pero añade un estado y un proceso para una pasarela simulada
  donde la falla ambigua no puede ocurrir ni probarse honestamente.

**Riesgos.** En producción, tratar un *timeout* como rechazo podría dejar un
cargo sin boletos. Se resolvería con idempotencia hacia la pasarela, un estado
"pendiente de verificación", consulta o *webhook* del cobro y conciliación
diaria (postergado).

**Evidencia.** `integration/payment-rejected.spec.ts` (RF-58: error del
proveedor y proveedor que no responde con `PAYMENT_TIMEOUT_MS` en 50 ms; un
`APPROVED` tardío no cambia el estado), `unit/simulated-payment-gateway.spec.ts`
(RF-59).

### DEC-016: Apartado por actualización condicional y compra interna `PENDING`

**Estado:** Validada. **Requisitos:** RF-24 a RF-27, RF-31, RF-52, RF-53,
RF-56 a RF-58, RF-70; RNF-1, RNF-2.

**Contexto.** DEC-014 exige apartar lugares antes de cobrar sin que otras
compras esperen a la pasarela, así que la compra no cabe en una sola
transacción. Hace falta una técnica atómica para apartar y un registro del
intento que reserve la clave de idempotencia y permita liberar lugares si el
proceso se cae a mitad del cobro.

**Decisión.** Es el flujo de las secciones 4.1 y 4.4:
- Cada tipo de boleto guarda un contador `available`, con
  `CHECK (available >= 0)` y `CHECK (available <= capacity)` como red de
  seguridad.
- El apartado es una actualización condicional por tipo
  (`SET available = available - n WHERE id = ? AND available >= n`) en una
  transacción corta, en orden de id. Si un tipo no se actualiza, se revierte
  todo y se responde cupo insuficiente sin registrar compra.
- En la misma transacción se inserta la compra `PENDING` con su folio, su
  detalle (cantidad y precio unitario por tipo) y la clave única por canal.
- El cobro ocurre fuera de transacción. Una segunda transacción la pasa a
  `CONFIRMED` (con boletos) o a `REJECTED` (devolviendo lugares), solo si sigue
  en `PENDING`.
- `PENDING` nunca es visible: la consulta por folio responde 404.
- Al arrancar, el backend barre las compras `PENDING` más antiguas que el
  tiempo límite del pago más un margen: devuelve sus lugares y las borra, lo que
  libera la clave.

**Por qué.** La base misma impide la sobreventa sin aislamiento `SERIALIZABLE`,
y la espera dura milisegundos, nunca el cobro. Una sola tabla con restricción
única resuelve las solicitudes simultáneas con la misma clave.

**Alternativas descartadas.**
- Bloqueo pesimista (`SELECT … FOR UPDATE` y conteo de ocupados): correcto, pero
  con más consultas y el mismo problema de orden de bloqueo.
- Bloqueo optimista con versión: muchos reintentos al competir por los últimos
  lugares y lógica de reintento propia.
- Un bloqueo durante todo el cobro: descartado por DEC-014.
- Tabla aparte para los apartados: obliga a garantizar la unicidad de la clave
  en dos tablas.
- Sin registro del intento: dos solicitudes con la misma clave apartarían y
  cobrarían dos veces, y una caída dejaría lugares retenidos.

**Consecuencias.** Añade el estado interno `PENDING` a DEC-004. Los `CHECK` van
en una migración SQL manual. El detalle por tipo fija el precio cobrado.

**Riesgos.** El contador duplica un dato derivable de los boletos; lo cubre la
prueba del invariante (disponibles + confirmados + apartados = capacidad). Si
el barrido borrara una compra cuyo pago sí se aprobó, habría cobro sin boletos:
es imposible con el simulador y su tiempo límite, y en producción lo resolvería
la conciliación postergada (DEC-015).

**Implementación y evidencia.** `purchases/purchases.service.ts`,
`purchases/purchase-sweeper.ts` (se ejecuta en `onApplicationBootstrap`, antes
de escuchar). `integration/check-constraints.spec.ts` (RF-27),
`integration/insufficient-capacity.spec.ts` (RF-24, RF-25),
`integration/purchase-sweeper.spec.ts` (RF-58: una `PENDING` antigua se barre;
una reciente y una confirmada no se tocan),
`concurrency/concurrent-purchases.spec.ts` (RNF-1, RNF-2, RF-27, RF-31). Para
demostrar que la prueba de concurrencia detecta el defecto, se quitó
`available >= n`: las compras que no cabían respondieron 500 en lugar de 409, y
se restauró la condición (DEC-023).

### DEC-017: Modelo de datos

**Estado:** Validada. **Requisitos:** RF-3, RF-8 a RF-10, RF-13 a RF-15,
RF-17, RF-23, RF-46 a RF-48, RF-51, RF-64, RF-67; RNF-4.

**Contexto.** El enunciado (§3.1) pide justificar el modelo de viajes, compras
y boletos.

**Decisión.** El modelo de la sección 3, con estas elecciones:
- Tabla `Location` con la zona horaria IANA de cada lugar; los viajes la
  referencian como origen y destino.
- Salida como instante absoluto (`timestamptz`); la búsqueda convierte el día
  local del origen a un rango de instantes.
- Importes en centavos enteros.
- UUID como identificador interno; el folio es el código legible, con su propia
  restricción única.
- `PurchaseItem` con clave primaria (compra, tipo): una fila por tipo con su
  cantidad y precio unitario.

**Por qué.** La zona horaria es un dato del lugar (DEC-009) y las listas de
origen y destino salen de un catálogo sin variantes. Los centavos evitan
redondeos en el total. El detalle por tipo es lo que el rechazo y el barrido
necesitan para devolver lugares, y su clave primaria impide tipos repetidos.

**Alternativas descartadas.**
- Origen y destino como texto en el viaje: admite variantes del mismo lugar y
  zonas horarias inconsistentes.
- `Decimal(10,2)`: igual de exacto, pero Prisma lo devuelve como un objeto
  propio que hay que convertir.
- Identificadores autoincrementales: enumerables y revelan el volumen de
  ventas.
- Sin detalle por tipo: no se sabría cuántos lugares liberar ni a qué precio se
  cobró.

**Evidencia.** `integration/check-constraints.spec.ts` (los siete `CHECK`
rechazan filas inválidas), `integration/seed.spec.ts` (RF-3, RF-5, RF-8,
RF-10). `npm run db:migrate`, `npm run db:seed` y `npm run db:reset`
verificados por comando.

### DEC-018: Pasarela de pago reemplazable con modo simulado

**Estado:** Validada. Reemplaza a DEC-010. **Requisitos:** RF-16, RF-26,
RF-36, RF-38, RF-44 a RF-46, RF-51, RF-58, RF-59.

**Contexto.** El desarrollador prioriza no invertir en la simulación del pago y
exige que integrar una pasarela real cambie solo el código de la integración.
Además, el número de tarjeta no debe llegar al backend (alcance PCI DSS): las
pasarelas reales tokenizan en el cliente.

**Decisión.**
- El servicio de compra depende de la interfaz `PaymentGateway`: `charge` con
  monto, moneda, referencia (folio), clave de idempotencia y token, que
  devuelve `APPROVED` o `DECLINED`. La falla y el tiempo límite los maneja el
  servicio (DEC-015). NestJS inyecta la implementación.
- `SimulatedPaymentGateway` decide con `PAYMENT_SIMULATION_MODE`: `approve` (o
  sin valor) aprueba, `decline` rechaza y `fail` lanza un error. Ignora el
  token.
- El contrato exige `payment.token`. El cliente web no muestra campo de pago:
  envía un token fijo (`tok_simulated`) desde un único punto,
  `src/frontend/lib/payment-token.ts`, donde iría el componente de una pasarela
  real.
- El token no se guarda: solo su huella entra en la de la solicitud.

**Por qué.** El contrato queda listo para una pasarela real (solo cambian la
clase del proveedor y el punto del frontend que obtiene el token) con el mínimo
código de simulación.

**Alternativas descartadas.**
- Valores de prueba por compra (DEC-010): permite mostrar los tres casos sin
  reiniciar, pero se descartó para acotar el alcance.
- Número de tarjeta en el contrato: lleva datos de tarjeta al backend.
- Campo de tarjeta con tokenizador simulado: código sin RF que lo exija.
- Variable de entorno sin token en el contrato: integrar una pasarela real
  obligaría a cambiar la API, el cliente y la colección de Postman.

**Consecuencias y riesgos.** Para mostrar un rechazo o una falla hay que
cambiar la variable y reiniciar el backend; la colección de Postman no puede
provocarlos por sí sola. Si se despliega con un modo distinto de `approve` por
error, se rechazan todas las compras.

**Evidencia.** `unit/simulated-payment-gateway.spec.ts` (RF-44, RF-45, RF-59).
`integration/confirmed-purchase.spec.ts` (RF-16: la pasarela recibe total,
`MXN`, folio, clave y token; la fila no guarda el token). Las pruebas inyectan
un proveedor falso por caso y no dependen de la variable.

### DEC-019: Contratos de la API

**Estado:** Validada. **Requisitos:** RF-1 a RF-7, RF-11 a RF-36, RF-47 a
RF-54, RF-60, RF-62 a RF-67, RF-70.

**Contexto.** El enunciado (§3.2) pide endpoints de consulta de viajes y
disponibilidad, registro y consulta de compra, con validación y códigos HTTP
acordes.

**Decisión.**

| Método y ruta (prefijo `/api`) | Uso |
| --- | --- |
| `GET /origins` | Orígenes con viajes futuros |
| `GET /destinations?origin=` | Destinos de ese origen |
| `GET /trips?origin=&destination=&date=YYYY-MM-DD` | Búsqueda por día local del origen |
| `GET /trips/:tripId` | Detalle, con el máximo por compra |
| `POST /web/purchases` y `POST /pos/purchases` | Compra por canal, con `Idempotency-Key` |
| `GET /purchases/:folio` | Consulta por folio |

- Lugares por nombre exacto, no por UUID, para que un lugar inexistente
  devuelva lista vacía.
- Cuerpo de compra: `tripId`, `contact { name, email }`,
  `items [{ ticketTypeId, quantity, passengerNames[] }]` y `payment { token }`.
- Códigos: 201 para compra confirmada o rechazada (un reintento idempotente
  devuelve lo mismo); 400 `VALIDATION_ERROR`; 404 `TRIP_NOT_FOUND`,
  `PURCHASE_NOT_FOUND` o `NOT_FOUND`; 409 `TRIP_DEPARTED`,
  `INSUFFICIENT_CAPACITY`, `IDEMPOTENCY_KEY_REUSED` o
  `IDEMPOTENCY_IN_PROGRESS`; 500 `INTERNAL_ERROR`.
- Un `tripId` o folio mal formado responde 404, igual que uno inexistente,
  para no revelar el formato válido.
- Importes en centavos; hora de salida en ISO 8601 con el desfase del origen,
  más `originTimezone`; correo de contacto siempre enmascarado.

**Por qué.** Sigue convenciones reconocibles (REST para colecciones,
`Idempotency-Key`, rechazo de pago como resultado de negocio) y la letra de la
spec.

**Alternativas descartadas.**
- Lugares por UUID: "Marte" respondería 400, contra RF-49.
- Clave en el cuerpo: se aparta de la convención (Stripe, IETF) y obliga a
  excluirla de la huella.
- Solo lista de pasajeros, sin cantidades: más compacta, pero reinterpreta
  RF-19, RF-20 y RF-63.
- 402 para pago rechazado: reservado en HTTP y tratado como error por los
  clientes, contra RF-54.
- 422 para viaje salido o clave reutilizada: defendible, pero RF-30 pide
  conflicto y se mantiene una sola convención.

**Riesgos.** Comparación exacta de nombres de lugar (DEC-011) y catálogo de
códigos repetido (DEC-013).

**Evidencia.** Cada ruta tiene su prueba de integración:
`origins-destinations`, `trip-search`, `trip-summary`, `trip-detail`,
`purchase-validation`, `confirmed-purchase`, `purchase-rejections`,
`insufficient-capacity`, `payment-rejected`, `purchase-idempotency*` y
`purchase-lookup` (todas en `integration/`).

### DEC-020: Parámetros operativos de la compra

**Estado:** Validada. **Requisitos:** RF-13, RF-53, RF-56 a RF-59; RNF-4.

**Contexto.** Faltaba fijar el tiempo límite del pago, el comportamiento del
modo de falla, el barrido y la generación del folio.

**Decisión.**
- Tiempo límite del pago: 5 s, configurable con `PAYMENT_TIMEOUT_MS`.
- El modo `fail` lanza un error inmediato; el *timeout* se prueba con un
  proveedor falso que nunca responde.
- Barrido solo al arrancar: compras `PENDING` con más de tiempo límite + 30 s.
- Folio con `crypto.randomInt`; si choca con la restricción única, se genera
  otro, hasta 3 intentos, y después responde 500.

**Por qué.** Cubre las dos formas de falla técnica (error y *timeout*) y la
caída del proceso sin infraestructura adicional; `crypto.randomInt` viene con
Node.js.

**Alternativas descartadas.**
- Sin tiempo límite: lugares retenidos indefinidamente si la pasarela se
  cuelga.
- Modo `fail` como *timeout*: cada demostración tardaría 5 s.
- Barrido periódico: con el proceso vivo, el tiempo límite ya cierra toda
  compra; sería una tarea programada sin casos nuevos.
- `Math.random` para el folio: predecible, y el folio es la única protección de
  la consulta.

**Riesgos.** Con varias instancias, el margen de 30 s sería la única protección
contra borrar una compra que otra instancia está cobrando; se asume una sola
instancia.

**Implementación y evidencia.** `purchases/payment-timeout.ts`,
`purchases/purchase-sweeper.ts`, `purchases/folio.ts`.
`integration/payment-rejected.spec.ts` (tiempo límite),
`integration/purchase-sweeper.spec.ts` (barrido y margen),
`integration/folio-collision.spec.ts` (RF-13: con el generador forzado a
repetir un folio ocupado, la compra se registra con otro).

### DEC-021: Estrategia de pruebas

**Estado:** Validada. **Requisitos:** todos los RF; RNF-1, RNF-2.

**Contexto.** La constitución exige TDD, una prueba o verificación por RF, una
prueba de concurrencia y una sola E2E.

**Decisión.**

| Carpeta | Herramienta | Qué cubre |
| --- | --- | --- |
| `src/backend/test/unit` | Jest | Lógica pura: folio, máscara, normalización, huella, total, pasarela simulada, errores |
| `src/backend/test/integration` | Jest y Supertest | La aplicación NestJS contra PostgreSQL real (`tickets_test`) |
| `src/backend/test/concurrency` | Jest y Supertest | Compras simultáneas por ambos canales y con la misma clave |
| `src/frontend/test/unit` | Jest y React Testing Library | Reglas de la interfaz con la API simulada |
| `tests/e2e` | Playwright | Una sola prueba del flujo principal |

- Integración y concurrencia vacían las tablas de `tickets_test` antes de cada
  archivo. Si la base falta, el arranque de Jest la crea y la migra.
- Las pruebas inyectan un proveedor de pago falso por caso.
- El rango del día local se prueba en integración, porque lo calcula
  PostgreSQL.

**Por qué.** La integridad del cupo solo se demuestra contra el motor real, y
un solo ejecutor simplifica configuración y comandos.

**Alternativas descartadas.**
- Base simulada o SQLite: no reproduce los `CHECK`, la actualización condicional
  ni los bloqueos de fila; la prueba de cupo demostraría algo falso.
- Vitest para el frontend: un segundo ejecutor y otra configuración.
- Verificación manual de la interfaz: más barata, pero no repetible.

**Riesgos.** Las pruebas contra la base real son más lentas y dependen de
Docker.

**Evidencia.** `npm test` sale con código 0 (backend 24 suites y 90 pruebas;
frontend 5 suites y 17 pruebas). `npm run test:e2e` sale con código 0 contra el
stack de Docker. La matriz completa por RF está en `validation.md`.

### DEC-022: Estructura, herramientas y ejecución local

**Estado:** Validada, salvo el arranque de Docker con un volumen vacío, que no
se probó. **Requisitos:** RF-1, RF-3, RF-6; enunciado §4.

**Contexto.** Hay que fijar cómo se organiza el repositorio, qué dependencias
entran y cómo se ejecuta, tanto para evaluar como para desarrollar.

**Decisión.**
- npm workspaces (`src/backend`, `src/frontend`), con un `tsconfig.base.json`
  común; Playwright en la raíz.
- Dos modos: `docker compose up --build` levanta base, backend y frontend
  (evaluación); `docker compose up -d db` más `npm run dev` para desarrollar con
  recarga en caliente.
- Las páginas son componentes de cliente. `lib/api` llama a `/api` y Next.js lo
  reenvía al backend con `rewrites` y `BACKEND_URL`, sin CORS. Solo se reenvían
  las rutas públicas.
- En Docker el backend se publica solo en `127.0.0.1:3001`. Al arrancar aplica
  las migraciones, carga el seed si la base está vacía, barre las `PENDING` y
  escucha. `BACKEND_URL` se pasa al construir la imagen del frontend.
- Dependencias mínimas: `class-validator` y `class-transformer` para validar;
  sin librería de fechas (PostgreSQL e `Intl` bastan); ESLint y Prettier.

```mermaid
flowchart LR
    subgraph eval ["Evaluación: docker compose up --build"]
        db1[("db :5432")] --> be1["backend 127.0.0.1:3001<br/>migra, seed si vacía, barre, escucha"]
        be1 --> fe1["frontend :3000<br/>BACKEND_URL=http://backend:3001"]
    end
    subgraph dev ["Desarrollo"]
        db2[("docker compose up -d db")] --> run["npm run dev<br/>backend :3001 y frontend :3000"]
    end
```

**Por qué.** Un solo comando reproducible para evaluar, recarga rápida para
desarrollar y el mínimo de dependencias.

**Alternativas descartadas.**
- Llamadas desde el servidor de Next.js (*Server Actions*): no ocultan más el
  backend (también son endpoints públicos) y obligan a pasar la clave de
  idempotencia del navegador a la acción.
- Solo PostgreSQL en Docker: obligaría a quien evalúa a instalar Node y seguir
  varios pasos. Se conserva como modo de desarrollo.
- CORS entre cliente y backend: más configuración y orígenes que mantener.
- Luxon o date-fns-tz: una dependencia para lo que PostgreSQL e `Intl`
  resuelven.
- Zod: válido, pero fuera de la convención de NestJS.
- pnpm, Nx o Turborepo: herramientas extra para dos paquetes.

**Versiones fijadas.** Node.js 24, TypeScript 5.9.3, NestJS 11.2.12,
Next.js 16.5.1, React 19.3.1, Tailwind CSS 4.3.5, Prisma 6.19.3,
PostgreSQL 17.12, Jest 30.5.2, Supertest 7.3.2, React Testing Library 16.3.3,
Playwright 1.65.2, ESLint 10.16.0 y Prettier 3.10.2. Tres versiones no son las
más recientes, a propósito:
- TypeScript sigue en 5 porque typescript-eslint 8 exige `<6.1`.
- Prisma sigue en 6: la 7 exige un adaptador de driver y mueve la URL a
  `prisma.config.ts`, y el plan usa el cliente clásico.
- NestJS sigue en 11.

**Ajustes de implementación.** La imagen del backend instala `openssl`, que el
motor de Prisma necesita en `node:24-bookworm-slim`. `next build` excluye
`src/frontend/test` del `tsconfig` de la app: la primera construcción falló
porque intentaba comprobar los tipos de las pruebas.

**Riesgos.** Olvidar `BACKEND_URL` al construir el frontend; un PostgreSQL local
ya ocupando el puerto 5432.

**Evidencia.** Verificados por comando: `npm install`, `npm run dev`,
`npm run db:migrate`, `npm run db:seed`, `npm run db:reset`, `npm test`,
`npm run lint`, `npm run format:check` y `docker compose up --build` (con el
volumen ya sembrado). El reenvío responde `GET /api/origins` en el puerto 3000 y
devuelve 404 para `POST /api/pos/purchases`.

### DEC-023: Rojo por rotura deliberada cuando el comportamiento ya existe

**Estado:** Implementada. **Requisitos:** constitución punto 8 (TDD); DEC-021.

**Contexto.** El orden SDD pone el prototipo antes de las pruebas del frontend,
la prueba de concurrencia llega con el apartado ya implementado y la E2E se
escribe con el flujo completo. En esos casos la prueba nueva pasa sin haber
fallado nunca, y no hay evidencia de que detecte un defecto.

**Decisión.** En esas tareas el rojo se demuestra rompiendo a propósito el
**código de producción** (nunca la prueba): se introduce el defecto que la
prueba dice cubrir, la prueba debe fallar por su aserción, se restaura el
código y la suite vuelve a verde. La rotura no se versiona.

**Por qué.** Conserva el propósito del rojo sin cambiar el orden de las fases.

**Alternativas descartadas.**
- Alterar la prueba: solo demuestra que la prueba alterada falla.
- Aceptar la prueba sin rojo: no hay evidencia de que pueda fallar.
- Escribir las pruebas del frontend antes del prototipo: contradice el orden
  SDD aprobado.
- Pruebas de mutación automatizadas: una herramienta más para pocos casos.

**Riesgos.** Dejar la rotura en el código por descuido; lo cubre restaurar y
volver a ejecutar la suite antes de cerrar la tarea.

**Aplicación.**

| Tarea | Rotura | Resultado |
| --- | --- | --- |
| T31, concurrencia | Quitar `available >= n` del `UPDATE` | Las que no cabían respondieron 500 en lugar de 409 |
| T33, búsqueda | Vaciar `min`, fijar destinos, quitar el bloqueo del botón | Fallaron RF-68, RF-50 y RF-40 |
| T34, compra | Quitar el tope, el aviso, el desglose y el bloqueo del envío | Fallaron RF-39, RF-61 y RF-40 |
| T35, resultado | Mostrar el código, folio como encabezado, sin aviso de cobro, vaciar el formulario | Fallaron RF-42, RF-55 y RF-69 |
| T39, E2E | Quitar el párrafo del folio | La E2E no encontró `Folio:` |

En todos los casos se restauró el código y la suite volvió a verde. El detalle
está en `validation.md`.

## 7. Riesgos y limitaciones

| Riesgo | Mitigación actual | Referencia |
| --- | --- | --- |
| El contador `available` duplica un dato derivable de los boletos | `CHECK` en la base y prueba del invariante | DEC-016 |
| El barrido podría liberar una compra cuyo cobro sí se aprobó | Imposible con el simulador; se asume una sola instancia | DEC-016, DEC-020 |
| Un *timeout* real podría dejar un cargo sin boletos | Ninguna; requiere conciliación (postergada) | DEC-015 |
| Conversiones de zona horaria cerca de la medianoche | Pruebas de integración en ese caso | DEC-009 |
| Catálogo de códigos de error repetido en API y cliente | Ninguna automática; un código desconocido se muestra con un mensaje genérico en español | DEC-013 |
| `BACKEND_URL` queda fijado al construir la imagen del frontend | Definido en `docker-compose.yml` | DEC-022 |
| Sin autenticación: el canal no es confiable y el folio es la única protección | El cliente no reenvía `/api/pos/*`, backend solo en `127.0.0.1`, folio de 31⁸ combinaciones | DEC-003, DEC-008 |
| Probar folios en masa | Ninguna; requiere límite de frecuencia (postergado) | DEC-008 |
| Mostrar rechazo o falla del pago exige reiniciar el backend | Documentado en el README | DEC-018 |
| El arranque de Docker con un volumen vacío no se probó | El mismo script de arranque sí se probó con la base sembrada | DEC-022 |

## 8. Decisiones postergadas

- **Autenticación del cajero (JWT).** El enunciado no la exige y no mitiga el
  riesgo principal, la sobreventa. En el canal web anónimo exigiría cuentas de
  cliente, y una clave fija en el navegador no protege nada. En su lugar, cada
  compra registra su canal según la ruta (DEC-003). Siguiente paso: usuario
  cajero sembrado, endpoint de login y *guard* en las rutas del punto de venta.
- **Conciliación de cobros ambiguos.** Estado "pendiente de verificación",
  reintentos idempotentes hacia la pasarela, consulta o *webhook* del cobro y
  conciliación diaria (DEC-015).
- **Límite de frecuencia de peticiones.** Mitigaría la prueba masiva de folios
  en la consulta pública (DEC-008).
- **Caducidad de las claves de idempotencia.** En producción suelen durar unas
  24 horas; sin volumen no se justifica (DEC-007).
- **Internacionalización.** Ningún RF pide otro idioma; los textos ya están
  centralizados (DEC-012), así que migrar sería mecánico.

## 9. Historial de cambios

- **2026-12-08, Constitución y Spec.** DEC-001 a DEC-013. Autenticación e i18n
  postergadas.
- **2026-12-08, Clarificación.** DEC-014 y DEC-015; precisiones en DEC-004,
  DEC-007 y DEC-008. Conciliación, límite de frecuencia y caducidad de claves
  postergados.
- **2026-12-08, Plan.** DEC-016 a DEC-019. DEC-018 reemplaza a DEC-010.
- **2026-12-09, cierre del Plan.** DEC-020 a DEC-022. Las pruebas pasan a vivir
  dentro de cada paquete (enmienda de la constitución). Revisión del plan:
  identificadores mal formados responden 404, reglas de la huella,
  normalización en mayúsculas, contenido del seed y reenvío solo de rutas
  públicas. Corregido el número de folios posibles (31⁸).
- **2026-12-09, Tareas.** DEC-023.
- **2026-12-09, Implementación (T1 a T39).** Todas las decisiones quedan
  implementadas. Desviaciones registradas: Prisma 6.19.3 en lugar de 7, código
  `NOT_FOUND` añadido, `openssl` en la imagen del backend y pruebas excluidas
  de `next build`.
- **2026-12-09, Validación.** Documento reestructurado: estados actualizados
  contra `validation.md`, diagramas de arquitectura y flujos, y el detalle por
  tarea movido a `tasks.md` y `validation.md`. Corregido «hasta 3 reintentos»
  del folio a «hasta 3 intentos», como hace el código.
