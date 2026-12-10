# Engineering Decisions

## 1. Contexto del proyecto

Servicio de venta de boletos para viajes con cupo limitado, con dos canales
concurrentes (cliente web de autoservicio y punto de venta operado por un
cajero). Cubre base de datos, API y cliente web; el pago externo se simula.
Principios vigentes en `docs/constitution.md`.

## 2. Resumen de arquitectura

Detalle en `specs/001-venta-boletos/plan.md`. En código están el arranque
(T1) y, desde T8, el módulo `prisma`: `PrismaService` conecta con PostgreSQL
al arrancar. Desde T10, los `CHECK` del plan (§3) están en la migración
`20261209185327_check_constraints`. Desde T11, `src/database/seed.ts` carga
el catálogo del plan (§3.1) solo si la base de negocio está vacía. Desde
T13 el backend expone el catálogo (`GET /origins`, `GET /destinations`,
`GET /trips` y, desde T16, `GET /trips/:tripId`). Desde T17,
`SimulatedPaymentGateway` lee `PAYMENT_SIMULATION_MODE`. El servicio de
compra sigue planeado.

Un backend NestJS expone una API REST sobre PostgreSQL (Prisma) y un frontend
Next.js la consume mediante un reenvío de `/api`. Los canales web y punto de
venta entran por controladores distintos que delegan en un único servicio de
compra (DEC-003). El cupo se protege con una actualización condicional sobre
un contador por tipo de boleto respaldada por `CHECK`, y el cobro ocurre fuera
de transacción con la compra en estado interno *PENDING* (DEC-016). El pago se
simula detrás de una interfaz reemplazable (DEC-018).

## 3. Modelo de datos

Aprobado en el Plan (DEC-017). La estructura está en
`src/database/schema.prisma` y en la migración `20261209182838_init` (T8).
Los `CHECK` están en `20261209185327_check_constraints` (T10). El catálogo
inicial está en `src/database/seed.ts` (T11): fechas relativas a la carga,
tres lugares, viajes de los próximos siete días y el viaje agotado con sus
compras confirmadas. `npm run db:reset` borra `tickets`, migra y lo vuelve a
cargar.

- **Location:** `id` UUID, `name` (único), `timezone` (IANA).
- **Trip:** `id` UUID, `originId`, `destinationId` (ambos a `Location`;
  `CHECK originId <> destinationId`), `departureAt` (`timestamptz`),
  `maxTicketsPerPurchase` (entero, por defecto 10; `CHECK > 0`). Índice por
  origen, destino y salida.
- **TicketType:** `id` UUID, `tripId`, `name` (único por viaje), `priceCents`
  (`CHECK > 0`), `capacity` (`CHECK > 0`), `available` (`CHECK >= 0` y
  `CHECK <= capacity`).
- **Purchase:** `id` UUID, `folio` `char(8)` único, `tripId`, `channel`
  (`WEB` | `POS`), `status` (`PENDING` | `CONFIRMED` | `REJECTED`),
  `idempotencyKey` (único junto con `channel`), `requestHash`, `contactName`,
  `contactEmail`, `totalCents`, `createdAt` y `updatedAt` (`timestamptz`).
  Índice por estado y fecha de creación para el barrido.
- **PurchaseItem:** clave primaria (`purchaseId`, `ticketTypeId`), `quantity`
  (`CHECK > 0`), `unitPriceCents`.
- **Ticket:** `id` UUID, `purchaseId`, `ticketTypeId`, `passengerName`. Índice
  por `purchaseId`. Solo deben existir en compras confirmadas; la base todavía
  no impone esa regla.

Los `id` UUID no tienen default en la base: los asigna Prisma Client
(`@default(uuid())`).

## 4. Decisiones de ingeniería

### DEC-001: Stack y estructura del repositorio

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** enunciado §3 (tres capas); RF pendientes de la spec.
- **Contexto:** el enunciado deja el stack a elección del candidato.
- **Decisión:** TypeScript `strict` en todas las capas; React con Next.js y
  Tailwind CSS (frontend), NestJS (API), Prisma sobre PostgreSQL (datos), Docker para el
  entorno local. Código en `src/{backend,frontend,database}`; pruebas dentro
  de cada paquete (`src/backend/test/{unit,integration,concurrency}`,
  `src/frontend/test/unit`) y la única E2E en `tests/e2e` (enmienda del Plan,
  2026-12-09; antes `tests/{unit,integration,concurrency,e2e}` en la raíz).
  Código en inglés y textos de usuario y documentación en español.
- **Alternativas consideradas:** el stack no se evaluó formalmente en la
  Constitución; la elección responde al dominio del desarrollador y a lo que
  sugiere el enunciado. Para las pruebas, mantenerlas en `tests/` en la raíz
  da una vista por tipo de prueba en un solo lugar, pero obliga a una
  configuración de Jest con varios proyectos y alias hacia `src/`; se
  descartó en el Plan.
- **Justificación:** un solo lenguaje en todas las capas; PostgreSQL ofrece
  transacciones y restricciones necesarias para proteger el cupo (DEC-002).
- **Consecuencias:** cada paquete tiene su `tsconfig.json` (extiende un
  `tsconfig.base.json` común) y su configuración de Jest; `npm test` en la raíz
  ejecuta ambas. El README enlaza la prueba de concurrencia, que ya no está a
  la vista en la raíz.
- **Riesgos:** las pruebas quedan en dos lugares más la E2E; se mitiga con el
  README.
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-002: Integridad del cupo y atomicidad de la compra

- **Estado:** Aprobada (estrategia técnica en DEC-016)
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** enunciado §2 (dos canales concurrentes, folio único) y §3.4 (capacidad por tipo de boleto).
- **Contexto:** dos canales venden sobre el mismo cupo a la vez.
- **Decisión:** la base de datos es la fuente de verdad del cupo; nunca se vende
  por encima de la capacidad del viaje ni de un tipo de boleto; compra, boletos
  y descuento de cupo se confirman o revierten juntos; un pago fallido no deja
  boletos emitidos; el folio es único por restricción en la base de datos.
- **Alternativas consideradas:** evaluadas en el Plan; ver DEC-016.
- **Justificación:** la sobreventa invalida el dominio.
- **Consecuencias:** se requiere una prueba de concurrencia en `src/backend/test/concurrency`.
- **Riesgos:** ver DEC-016.
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-003: Un controlador por canal sobre un único servicio de compra

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** enunciado §2 (venta por dos canales concurrentes: web de autoservicio y punto de venta operado por un cajero); DEC-002.
- **Contexto:** los dos canales venden sobre el mismo cupo. En producción suelen
  tener contratos distintos (autenticación del cajero, forma de pago, ticket o
  corte de caja), pero en esta prueba esos contratos todavía no difieren.
- **Decisión:** cada canal tiene su propio controlador de compra (web y punto de
  venta). Ambos son delgados (validan y delegan) y llaman al **mismo** servicio
  de compra, que es el único lugar donde se descuenta cupo. El canal de cada
  compra lo determina el controlador que recibe la petición, no un campo que
  envíe el cliente. El punto de venta no tiene interfaz: el cajero se simula con
  una colección de Postman. Las rutas concretas se definen en el Plan.
- **Alternativas consideradas:**
  - Un solo endpoint con el canal como dato del cuerpo: más simple, pero mezcla
    los canales y obliga a separar después cuando sus contratos diverjan.
  - Lógica de compra independiente por canal: descartada, porque duplicaría el
    descuento de cupo y con él el riesgo de sobreventa.
- **Justificación:** reproduce el patrón habitual en producción (entradas por
  canal, núcleo compartido). La protección del cupo se implementa y se prueba
  una sola vez, y cualquier diferencia futura del cajero (JWT, pago en efectivo)
  se añade en su controlador sin tocar el servicio.
- **Consecuencias:** hay dos controladores y sus pruebas de API. La prueba de
  concurrencia debe lanzar compras simultáneas por ambos canales. La colección
  de Postman vive en `docs/postman/` (Plan).
- **Riesgos:** sin autenticación, cualquiera puede llamar al endpoint del punto
  de venta, así que el canal registrado no es confiable. Se acepta como
  limitación conocida, ligada a la autenticación postergada. Mitigación
  parcial (Plan, DEC-022): el frontend no reenvía `/api/pos/*` y el backend
  solo se publica en `127.0.0.1`, así que desde la web pública no se alcanza
  la ruta del punto de venta.
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-004: Estados de la compra y rechazos

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-12, RF-23, RF-24, RF-25, RF-26, RF-32, RF-33; RNF-2.
- **Contexto:** el enunciado pide consultar el "estado" de una compra por folio
  y que el cobro pase por un proveedor externo que puede fallar.
- **Decisión:** una compra registrada solo puede estar *confirmada* (con
  boletos y lugares descontados) o *rechazada* (pago rechazado: con folio, sin
  boletos y sin descontar lugares). La falta de cupo, una salida ya pasada o
  una validación fallida responden con error y no registran compra. Si no hay
  cupo suficiente no se procesa el cobro. La compra es todo o nada: no hay venta
  parcial. Ante un pago rechazado la API responde con la compra (folio y
  estado), no con el cuerpo de error, como Adyen o Braintree tratan un rechazo
  como resultado de negocio. La interfaz destaca que no hubo cobro, muestra el
  folio en segundo plano como referencia para soporte y ofrece intentar de
  nuevo conservando los datos con una clave nueva (RF-54, RF-55, RF-69;
  Clarificación).
- **Alternativas consideradas:**
  - Solo *confirmada*, sin registrar pagos fallidos: el "estado" casi no aporta
    información y no queda rastro de los intentos de cobro.
  - Reserva previa con expiración (*pendiente*, *expirada*): más realista, pero
    añade estados, un proceso de expiración y casos límite que el pago simulado
    no justifica.
  - Registrar también la falta de cupo como *rechazada*: mezcla causas,
    genera folios sin intento de cobro y vuelve ambigua la respuesta.
  - Venta parcial: complica el monto cobrado y qué pasajeros quedan fuera.
- **Justificación:** una compra existe cuando hubo un intento de cobro, como en
  un checkout real; la falta de inventario antes de cobrar no crea pedido.
- **Consecuencias:** la prueba de concurrencia puede contar exactamente las
  compras confirmadas esperadas. El orden de la operación debe garantizar que
  no se cobra sin cupo (estrategia en el Plan).
- **Riesgos:** la demanda no atendida por falta de cupo no queda registrada en
  la base de datos.
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-005: Tipos de boleto como alcance obligatorio

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-4, RF-5, RF-8, RF-9, RF-11, RF-15, RF-24, RF-27; enunciado §3.4.
- **Contexto:** el enunciado pide contemplar varios tipos de boleto por viaje
  (cada uno con capacidad y precio) y deja su implementación como deseable.
- **Decisión:** se implementa y sus RF son `[Obligatorio]` por decisión del
  desarrollador. Todo viaje tiene al menos un tipo de boleto; la capacidad del
  viaje es la suma de las capacidades de sus tipos; una compra puede mezclar
  tipos del mismo viaje y el todo o nada aplica a la combinación completa. El
  total es la suma de precio por cantidad de cada tipo.
- **Alternativas consideradas:**
  - Mantener los RF como `[Deseable]`: señalaría como recortable algo que se
    compromete a entregar y sus pruebas no serían exigibles.
  - Capacidad del viaje independiente de la de sus tipos: obliga a vigilar dos
    límites y admite configuraciones inconsistentes.
  - Un solo tipo por compra: obliga a dos folios y dos cobros para un grupo.
- **Justificación:** con la capacidad como suma basta con proteger el cupo de
  cada tipo para proteger el del viaje; el flujo con un solo tipo es un caso
  particular del mismo modelo.
- **Consecuencias:** `AGENTS.md` actualizado. La prueba de concurrencia debe
  cubrir el cupo por tipo.
- **Riesgos:** más casos de validación (tipo que no pertenece al viaje, compra
  mixta con un tipo sin cupo).
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-006: Máximo de boletos por compra como dato del viaje

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-6, RF-10, RF-21, RF-39.
- **Contexto:** hace falta limitar cuántos boletos se piden en una compra (un
  nombre por boleto, acaparamiento).
- **Decisión:** cada viaje define su máximo de boletos por compra, con valor por
  defecto de 10; se aplica al total de boletos de la compra, sumando tipos, y es
  igual para ambos canales. La API lo devuelve con el viaje.
- **Alternativas consideradas:**
  - Variable de entorno global: trata una regla de negocio como configuración
    técnica, exige reiniciar para cambiarla y el frontend no la conoce.
  - Parámetro global en una tabla de configuración: añade una tabla genérica
    sin panel para editarla.
  - Sin máximo: solo limita el cupo; permite peticiones de cientos de boletos.
- **Justificación:** en la venta real el límite es una regla de negocio y suele
  fijarse por evento o viaje.
- **Consecuencias:** no contradice la constitución (punto 11): es un dato del
  dominio, no configuración. El valor se define en el seed.
- **Riesgos:** sin panel de administración solo se cambia por seed o SQL.
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-007: Clave de idempotencia obligatoria en la compra

- **Estado:** Aprobada (la estrategia técnica se fija en el Plan)
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-28, RF-29, RF-30, RF-31, RF-46, RF-51, RF-52, RF-53, RF-67, RF-70; DEC-003, DEC-016.
- **Contexto:** un doble clic o un reintento tras un *timeout* puede duplicar
  compra, cobro y descuento de cupo, en ambos canales.
- **Decisión:** toda solicitud de compra exige una clave de idempotencia. Misma
  clave con los mismos datos devuelve la compra original sin cobrar ni
  descontar de nuevo; misma clave con datos distintos se rechaza con conflicto;
  solicitudes simultáneas con la misma clave registran como máximo una compra.
  Precisiones de la Clarificación:
  - "Mismos datos" son viaje, cantidad por tipo, contacto, pasajeros y dato de
    pago; del dato de pago solo se guarda una huella no reversible (RF-46,
    RF-51).
  - La clave solo queda ligada cuando se registra una compra (*confirmada* o
    *rechazada*); tras un error sin registro, el reintento se procesa como
    compra nueva (RF-52, RF-53). Mientras la compra se cobra, la clave queda
    reservada y una solicitud con ella recibe un conflicto (RF-70; Plan,
    DEC-016).
  - La huella se calcula sobre los datos normalizados (RF-65), descartando
    los tipos con cantidad 0 y ordenando los demás por id; el orden de los
    pasajeros sí cuenta. En la duda se considera "distinto": un conflicto
    falso solo obliga a usar otra clave, mientras que un "igual" falso
    devolvería una compra que no corresponde (Plan, 2026-12-09).
  - Las claves son independientes por canal (RF-67), como la separación por
    cliente de Stripe y del borrador de la IETF sobre `Idempotency-Key`; sin
    autenticación, el canal es la única identidad de quien llama.
- **Alternativas consideradas:**
  - Solo desactivar el botón en la interfaz: no cubre reintentos ni el canal
    del cajero.
  - Detección heurística (mismo correo y viaje en un intervalo): frágil y
    bloquea compras legítimas.
  - Comparar sin el dato de pago, o no comparar nada: descartadas por el
    desarrollador en favor de una comparación completa.
  - Guardar también los resultados de error: un reintento nunca podría tener
    éxito aunque se liberara cupo.
  - Clave única en todo el sistema: mezcla clientes distintos en un mismo
    espacio de claves.
- **Justificación:** un cobro doble es tan grave para el cliente como una
  sobreventa; es el patrón estándar de las pasarelas de pago.
- **Consecuencias:** el cliente web genera una clave por intento y la reutiliza
  al reintentar; tras un pago rechazado, un nuevo intento usa una clave nueva.
- **Riesgos:** el dato de pago es un token de pasarela, no un número de
  tarjeta (DEC-018), así que su huella no expone datos de tarjeta. Las claves
  no caducan (postergado).
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-008: Datos del comprador y protección de la consulta por folio

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-13, RF-14, RF-18, RF-19, RF-32, RF-33, RF-60, RF-62, RF-65, RF-66; RNF-4.
- **Contexto:** sin autenticación, cualquiera que conozca un folio puede
  consultar la compra.
- **Decisión:** cada compra captura nombre y correo de contacto y cada boleto el
  nombre de su pasajero. El folio es único y no predecible: 8 caracteres al
  azar, en mayúsculas, sin caracteres ambiguos (`0`, `O`, `1`, `I`, `L`), y la
  consulta ignora mayúsculas y espacios exteriores. La consulta por folio
  muestra el correo enmascarado como `s***@gmail.com`.
  Normalización (Plan, 2026-12-09; RF-65): los nombres se guardan recortados,
  con espacios internos reducidos a uno, en forma Unicode NFC y en mayúsculas
  conservando acentos, como es habitual en boletos de transporte; el correo se
  guarda recortado y en minúsculas. Se descartó capitalizar (rompe nombres
  como "McDonald" o "de la Cruz") y guardar como se escribió y mostrar en
  mayúsculas (obligaría a comparar la huella con otra regla).
- **Alternativas consideradas:**
  - Sin datos personales: poco realista para un boleto de viaje.
  - Solo contacto por compra, sin nombre por boleto: más simple, pero menos
    fiel al dominio.
  - Folio secuencial: permitiría enumerar compras ajenas.
  - UUID como folio: imposible de adivinar, pero imposible de dictar por el
    cajero o teclear en la consulta.
- **Justificación:** los datos personales exigen que el folio no se pueda
  adivinar y que la consulta pública exponga lo mínimo.
- **Consecuencias:** el formulario crece con la cantidad de boletos (acotada por
  DEC-006).
- **Riesgos:** el folio sigue siendo la única protección; los nombres de
  pasajeros son visibles para quien lo conozca. Con un alfabeto de 31
  caracteres hay 31⁸ ≈ 853 mil millones de combinaciones (corregido en el
  Plan), así que adivinar un folio es impráctico, pero probar folios en masa
  es posible mientras no se limite la frecuencia de peticiones (postergado).
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-009: Fechas y horas en la zona horaria del origen

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-1, RF-3, RF-6, RF-23.
- **Contexto:** el filtro de fecha cubre un día completo, que depende de la zona
  horaria en que se interprete.
- **Decisión:** la fecha de búsqueda y la hora de salida se expresan en la hora
  local del origen del viaje. "La salida ya pasó" compara instantes absolutos.
- **Alternativas consideradas:** zona horaria del servidor o de quien compra:
  un viaje nocturno podría aparecer en otro día.
- **Justificación:** es como se publican los horarios en transporte real.
- **Consecuencias:** cada origen necesita una zona horaria conocida (cómo se
  guarda, en el Plan).
- **Riesgos:** conversiones de zona horaria mal probadas; requiere casos de
  prueba cerca de la medianoche.
- **Implementación:** parcial en T14 y T15 (2026-12-09). `GET /trips` acota el
  día con `AT TIME ZONE` de la zona del origen y excluye lo ya salido
  comparando instantes (`departureAt > now()`). T15 formatea `departureAt` del
  resultado de búsqueda con `Intl` (`longOffset`) en ISO 8601 y el desfase del
  origen. El mismo formato en `GET /trips/:tripId` sigue en T16. La
  comprobación al comprar (RF-23) sigue pendiente.
- **Evidencia de validación:** T14. `RF-1: viaje cerca de medianoche cae en el
  día del origen` y `RF-3: excluye el viaje ya salido`, contra `tickets_test`.
  T15. `RF-6: hora con desfase del origen` (Mérida `-06:00`, Cancún `-05:00`).

### DEC-010: Pago simulado con datos de prueba

- **Estado:** Reemplazada por DEC-018 (Plan, 2026-12-08)
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-16, RF-26, RF-36, RF-44, RF-45, RF-46; constitución punto 10.
- **Contexto:** para demostrar el caso de pago rechazado en la demo, en el canal
  del cajero y en la prueba E2E hace falta provocarlo a voluntad.
- **Decisión:** cada compra incluye un dato de pago simulado; ciertos valores
  documentados provocan el rechazo y cualquier otro aprueba. El dato no se
  almacena.
- **Alternativas consideradas:**
  - Regla por monto: artificial y dependiente de los precios del seed.
  - Modo global del servidor: no permite mostrar ambos casos sin reiniciar.
  - Rechazo aleatorio: no es reproducible.
- **Justificación:** reproduce las tarjetas de prueba de las pasarelas reales y
  funciona igual en ambos canales.
- **Consecuencias:** el formulario web añade un campo de pago; las pruebas
  unitarias y de integración pueden además sustituir el proveedor por un falso.
- **Riesgos:** ninguno relevante mientras el dato no se persista.
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-011: Listas dependientes de origen y destino y búsqueda sin resultados

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-2, RF-47, RF-48, RF-49, RF-50; RF-7, RF-34.
- **Contexto:** los tres filtros son obligatorios y el usuario necesita saber qué
  orígenes y destinos existen.
- **Decisión:** la interfaz elige el origen de una lista y la lista de destinos
  se reduce a los de ese origen. Solo aparecen lugares con al menos un viaje
  que no ha salido, aunque esté agotado. Una búsqueda con filtros válidos sin
  coincidencias, incluso con un lugar inexistente, devuelve una lista vacía; el
  404 se reserva para recursos pedidos por identificador.
- **Alternativas consideradas:**
  - Texto libre: un error de dedo deja la búsqueda vacía sin explicación.
  - Dos listas independientes: permiten combinaciones sin ruta.
  - 404 para una búsqueda sin resultados: semánticamente incorrecto.
  - 400/422 para un lugar fuera del catálogo: más preciso, pero añade una regla
    y un caso borde (lugar real sin viajes futuros).
- **Justificación:** es el patrón de las líneas de autobús y la convención REST
  para búsquedas sobre una colección.
- **Consecuencias:** la API expone orígenes y destinos por origen.
- **Riesgos:** un cliente de la API que escriba mal un lugar recibe una lista
  vacía sin indicación del error.
- **Implementación:** parcial en T13 (2026-12-09). `GET /origins` y
  `GET /destinations?origin=` devuelven lugares con al menos un viaje futuro,
  aunque esté agotado. Un origen inexistente o sin viajes futuros responde
  lista vacía; falta `origin` responde 400. T14 (2026-12-09) deja
  `GET /trips` con filtros válidos sin coincidencias, lugar inexistente o
  fecha pasada en 200 y lista vacía (RF-49). La interfaz sigue con datos mock.
- **Evidencia de validación:** T13. `RF-47: solo orígenes con viajes futuros,
  incluidos agotados`, `RF-48: destinos del origen`, `origen inexistente →
  lista vacía` y `falta origin → 400`, contra `tickets_test`. T14.
  `RF-49: sin coincidencias o lugar inexistente → lista vacía`.

### DEC-012: Módulo central de textos de la interfaz, sin librería de i18n

- **Estado:** Aprobada (se concreta en el Plan)
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RNF-3; RF-42.
- **Contexto:** se quiere centralizar los textos y facilitar otro idioma en el
  futuro.
- **Decisión:** todos los textos de la interfaz viven en un único módulo en
  español que los componentes importan. No se añade librería de i18n.
- **Alternativas consideradas:**
  - Librería de i18n desde ahora: dependencia y configuración sin RF que la
    pida, para un solo idioma.
  - Textos en cada componente: dispersos y difíciles de migrar.
- **Justificación:** obtiene la centralización sin dependencias y deja la
  migración a i18n como un cambio mecánico.
- **Consecuencias:** la prueba E2E puede reutilizar los mismos textos.
- **Riesgos:** ninguno relevante.
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-013: Código de error estable en inglés en el cuerpo de error

- **Estado:** Aprobada (catálogo de códigos en el Plan)
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-35, RF-42; constitución puntos 3 y 7.
- **Contexto:** la interfaz debe distinguir la causa de un rechazo y mostrarla
  en su propio texto.
- **Decisión:** el cuerpo de error uniforme incluye un código estable en inglés
  (p. ej. `INSUFFICIENT_CAPACITY`, `PAYMENT_DECLINED`) además del mensaje en
  español.
- **Alternativas consideradas:** solo el mensaje: la interfaz tendría que
  comparar textos para decidir qué mostrar.
- **Justificación:** el código es un identificador (inglés, según la
  constitución) y el mensaje es para personas (español); es el patrón de las
  APIs públicas.
- **Consecuencias:** el frontend traduce códigos a textos con el módulo de
  DEC-012.
- **Riesgos:** el catálogo de códigos debe mantenerse sincronizado entre API y
  frontend.
- **Implementación:** parcial en T12 (2026-12-09). El catálogo y `DomainError`
  están en `src/backend/src/common`. Los códigos de DEC-019 tienen mensaje en
  español. Una ruta inexistente usa `NOT_FOUND` (`No se encontró el recurso.`),
  código que el plan no enumeraba, con el mismo cuerpo. El frontend conserva su
  copia y no se modificó.
- **Evidencia de validación:** T12. Falta que cada código salga del endpoint
  que lo provoca.

### DEC-014: Lugares ocupados durante el cobro

- **Estado:** Aprobada (técnica atómica en DEC-016)
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-23, RF-25, RF-27, RF-56, RF-57; RNF-1; DEC-002.
- **Contexto:** dos compras distintas (por ejemplo, web y punto de venta)
  pueden competir por los últimos lugares mientras una de ellas se cobra. Leer
  la disponibilidad y luego cobrar deja una carrera en la que ambas leen
  "queda 1" y ambas confirman.
- **Decisión:** antes de cobrar, la compra ocupa sus lugares de forma que solo
  una compra pueda tomarlos; mientras se cobra, cuentan como ocupados para las
  demás, que se rechazan por cupo sin cobro. Si el pago se rechaza o falla, se
  liberan de inmediato. La hora de salida se comprueba al recibir la compra;
  una compra aceptada a tiempo se completa aunque la salida pase durante el
  cobro.
- **Alternativas consideradas:**
  - Que la otra compra espere al final del cobro: forma filas detrás de una
    llamada externa y obliga a mantener un bloqueo durante ella.
  - Cobrar primero y devolver si no hay lugar: viola RF-25.
  - Volver a comprobar la salida tras el cobro: podría rechazar una compra ya
    cobrada.
- **Justificación:** garantiza que nunca se cobra sin lugar y que nadie espera
  la operación de otro; es como apartar inventario durante un checkout real.
- **Consecuencias:** una compra puede rechazarse por un lugar que acaba
  liberándose; puede reintentar con su misma clave (RF-53).
- **Riesgos:** la ventana de rechazo "falso" crece con la latencia del
  proveedor de pago.
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-015: Falla técnica del proveedor de pago tratada como rechazo

- **Estado:** Aprobada (el tiempo límite se fija en el Plan)
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-45, RF-57, RF-58, RF-59; DEC-004, DEC-018.
- **Contexto:** una pasarela real puede no responder, estar caída o devolver un
  error interno; un *timeout* a mitad del cobro es ambiguo (el cargo pudo
  hacerse).
- **Decisión:** si el proveedor falla o no responde dentro de un tiempo límite,
  la compra se registra como *rechazada*, sin boletos, y se liberan sus
  lugares. El modo de falla del proveedor simulado la reproduce (DEC-018).
- **Alternativas consideradas:**
  - Fuera de alcance, solo documentado: no demuestra robustez ante el error.
  - Error sin registrar compra: contradice DEC-004 (hubo intento de cobro) y no
    deja rastro para conciliar.
  - Estado "pendiente de verificación" con conciliación: es lo que se hace en
    producción, pero añade un estado y un proceso para una pasarela simulada
    donde la falla ambigua no puede ocurrir ni probarse honestamente.
- **Justificación:** garantiza que nunca hay boletos sin cobro aprobado ni
  lugares retenidos indefinidamente, sin estados nuevos.
- **Consecuencias:** la interfaz muestra la compra como rechazada.
- **Riesgos:** en producción, tratar un *timeout* como rechazo podría dejar un
  cargo sin boletos; se resolvería con idempotencia hacia la pasarela, un
  estado "pendiente de verificación", consulta o *webhook* del estado del cobro
  y conciliación diaria (postergado).
- **Implementación:** pendiente.
- **Evidencia de validación:** pendiente.

### DEC-016: Apartado por actualización condicional y compra interna *PENDING*

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-24, RF-25, RF-26, RF-27, RF-31, RF-52, RF-53,
  RF-56, RF-57, RF-58, RF-70; RNF-1, RNF-2; DEC-002, DEC-004, DEC-007, DEC-014,
  DEC-015.
- **Contexto:** DEC-014 exige apartar lugares antes de cobrar sin que otras
  compras esperen al proveedor de pago, así que la compra no cabe en una sola
  transacción. Hace falta una técnica atómica para apartar y un registro del
  intento que reserve la clave de idempotencia y permita liberar lugares si el
  proceso se cae a mitad del cobro.
- **Decisión:**
  - Cada tipo de boleto guarda un contador de lugares disponibles con
    `CHECK (available >= 0)` y `CHECK (available <= capacity)` como red de
    seguridad en la base de datos.
  - El apartado es una actualización condicional por tipo
    (`SET available = available - n WHERE id = ? AND available >= n`), en una
    transacción corta y en orden de id para evitar interbloqueos en compras
    mixtas. Si un tipo no se actualiza, se revierte todo y se responde por
    cupo insuficiente sin registrar compra.
  - En la misma transacción se inserta la compra en estado interno *PENDING*
    con su folio, su detalle por tipo (cantidad y precio unitario) y la clave
    única por canal. El cobro ocurre fuera de transacción; una segunda
    transacción la pasa a *confirmada* (con boletos) o a *rechazada*
    (devolviendo los lugares), solo si sigue en *PENDING*.
  - *PENDING* nunca es visible: la consulta por folio la trata como
    inexistente. Una solicitud con la misma clave mientras la compra está en
    *PENDING* recibe un conflicto (`IDEMPOTENCY_IN_PROGRESS`).
  - Al arrancar, el backend barre las compras *PENDING* más antiguas que el
    tiempo límite del pago más un margen: devuelve sus lugares y las borra, lo
    que libera la clave (RF-53).
- **Alternativas consideradas:**
  - Bloqueo pesimista (`SELECT … FOR UPDATE` y conteo de ocupados): correcto,
    pero con más consultas y el mismo problema de orden de bloqueo.
  - Bloqueo optimista con versión y reintentos: muchos reintentos cuando se
    compite por los últimos lugares y lógica de reintento propia.
  - Un bloqueo durante todo el cobro: descartado por DEC-014.
  - Tabla aparte para los apartados: mantiene DEC-004 literal, pero añade una
    tabla y obliga a garantizar la unicidad de la clave en dos tablas.
  - Sin registro del intento: dos solicitudes simultáneas con la misma clave
    apartarían y cobrarían dos veces (viola RF-31), y una caída dejaría
    lugares retenidos.
- **Justificación:** la propia base de datos impide la sobreventa sin
  aislamiento `SERIALIZABLE` (en `READ COMMITTED` la segunda actualización
  espera a la primera y reevalúa la condición); la espera dura milisegundos,
  nunca el cobro. Una sola tabla con una restricción única resuelve RF-31.
- **Consecuencias:** matiza DEC-004: además de *confirmada* y *rechazada*
  existe un estado interno *PENDING*, nunca expuesto. Los `CHECK` se escriben
  en una migración SQL manual (Prisma no los declara en el esquema). El detalle
  por tipo fija el precio cobrado (RF-15, RF-61).
- **Riesgos:** el contador duplica un dato derivable; se cubre con una prueba
  de integración del invariante (disponibles + confirmados + apartados =
  capacidad). Si el barrido borrara una compra cuyo pago sí se aprobó, habría
  cobro sin boletos; es imposible con el proveedor simulado y su tiempo
  límite, y en producción se resolvería con la conciliación postergada
  (DEC-015).
- **Implementación:** parcial en T10 (2026-12-09). La migración
  `20261209185327_check_constraints` añade `CHECK (available >= 0)` y
  `CHECK (available <= capacity)`. La actualización condicional, la compra
  interna *PENDING* y el barrido siguen pendientes.
- **Evidencia de validación:** T10. `RF-27: la base rechaza available
  negativo` y `RF-27: la base rechaza available mayor que capacity` pasan
  contra `tickets_test`. El resto de esta decisión no está validado.

### DEC-017: Modelo de datos

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-3, RF-8, RF-9, RF-10, RF-13, RF-14, RF-15,
  RF-17, RF-23, RF-46, RF-47, RF-48, RF-51, RF-64, RF-67; RNF-4; DEC-009,
  DEC-016.
- **Contexto:** el enunciado (§3.1) pide justificar el modelo de viajes,
  compras y boletos; DEC-016 fija el contador y la compra *PENDING*.
- **Decisión:** el modelo de la sección 3, con estas elecciones:
  - Tabla `Location` con la zona horaria IANA de cada lugar; los viajes la
    referencian como origen y destino.
  - Salida guardada como instante absoluto (`timestamptz`); la búsqueda
    convierte el día local del origen a un rango de instantes.
  - Importes en centavos enteros.
  - UUID como identificador de viaje, tipo de boleto, compra y boleto; el
    folio es el código legible, con su propia restricción única.
  - `PurchaseItem` con clave primaria (compra, tipo): una fila por tipo con su
    cantidad y precio unitario.
- **Alternativas consideradas:**
  - Origen y destino como texto en el viaje, con la zona horaria repetida:
    admite variantes del mismo lugar y zonas horarias inconsistentes.
  - `Decimal(10,2)` para importes: igual de exacto, pero Prisma lo devuelve
    como objeto propio que hay que convertir en la API y el frontend.
  - Identificadores autoincrementales: más legibles, pero enumerables y
    revelan el volumen de ventas.
  - Sin detalle por tipo: no se sabría cuántos lugares liberar ni a qué precio
    se cobró.
- **Justificación:** la zona horaria del origen es un dato del lugar (DEC-009)
  y las listas de RF-47 y RF-48 salen de un catálogo sin variantes; los
  centavos evitan redondeos en el total (RF-15); el detalle por tipo es lo que
  el barrido y el pago rechazado necesitan para devolver lugares (DEC-016) y
  su clave primaria refuerza RF-64 en la base de datos.
- **Consecuencias:** la API convierte centavos a pesos solo al presentar (o
  expone centavos; se define con los contratos). Los `CHECK` van en una
  migración SQL manual.
- **Riesgos:** conversiones de zona horaria; requieren pruebas cerca de la
  medianoche (DEC-009).
- **Implementación:** parcial en T8 y T10 (2026-12-09).
  `src/database/schema.prisma` y la migración `20261209182838_init` crean las
  seis tablas, los enums `Channel` y `PurchaseStatus`, los índices y las
  unicidades del plan (§3), y `maxTicketsPerPurchase` con default 10.
  `PrismaService` (`src/backend/src/prisma`) conecta al arrancar y se
  desconecta al cerrar. Las columnas `id` son UUID sin default en PostgreSQL;
  Prisma Client asigna el valor. T10 añadió los `CHECK` del plan en
  `20261209185327_check_constraints`, editada a mano porque Prisma no los
  declara. T11 añadió `src/database/seed.ts`. Carga el catálogo del plan
  (§3.1) solo si `Location`, `Trip`, `TicketType`, `Purchase`, `PurchaseItem`
  y `Ticket` están vacías. El viaje agotado incluye cinco compras
  `CONFIRMED` por el canal `WEB` cuyos boletos igualan la capacidad; la clave
  y la huella de esas filas son marcas de demostración (`seed-<folio>`), no
  la huella de RF-51. `npm run db:reset` borra la base de desarrollo, aplica
  las migraciones y vuelve a ejecutar ese archivo.
- **Evidencia de validación:** T8, por comando. `npm run db:migrate` aplicó
  `20261209182838_init` (código 0) y una segunda ejecución respondió
  `Already in sync` (código 0). El backend arrancó con `PrismaModule` y
  `GET /api` respondió 200 `{"status":"ok"}`; PostgreSQL tenía una sesión
  sobre `tickets` desde las 18:29:20 UTC. T10, por integración: las siete
  pruebas de `check-constraints.spec.ts` rechazan las filas inválidas contra
  `tickets_test` (código 0) y el catálogo de `tickets` y `tickets_test` muestra
  los siete `CHECK`. T11, por integración contra `tickets_test` y por
  comando contra `tickets`: las seis pruebas de `seed.spec.ts` pasan (código
  0) y `npm run db:seed` / `npm run db:reset` salen con código 0. No hay
  prueba del resto de las reglas de negocio de estos requisitos.

### DEC-018: Pasarela de pago reemplazable con modo simulado por configuración

- **Estado:** Aprobada (reemplaza a DEC-010)
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-16, RF-26, RF-36, RF-38, RF-44, RF-45, RF-46,
  RF-51, RF-58, RF-59; constitución punto 10; DEC-007, DEC-015.
- **Contexto:** el desarrollador prioriza no invertir en la simulación del pago
  y exige que integrar una pasarela real cambie solo el código de la
  integración. Además, el número de tarjeta no debe llegar al backend (alcance
  PCI DSS); las pasarelas reales tokenizan en el cliente.
- **Decisión:**
  - El servicio de compra depende de una interfaz `PaymentGateway`
    (`charge` con monto, moneda, referencia, clave de idempotencia y token) que
    devuelve aprobado o rechazado; la falla y el tiempo límite los maneja el
    servicio (DEC-015). NestJS inyecta la implementación por configuración.
  - `SimulatedPaymentGateway` decide el resultado con la variable de entorno
    `PAYMENT_SIMULATION_MODE` (`approve` por defecto, `decline`, `fail`) e
    ignora el token.
  - El contrato de compra exige `payment.token` (RF-36). El frontend no muestra
    campo de pago: envía un token fijo desde un único punto del código, donde
    iría el componente de una pasarela real. El cajero lo envía desde Postman.
  - El token no se guarda en claro; solo su huella entra en la de la solicitud
    (RF-46, RF-51).
  - Las pruebas inyectan un proveedor falso por caso; no dependen de la
    variable.
- **Alternativas consideradas:**
  - Valores de pago de prueba por compra (DEC-010): permite mostrar los tres
    casos sin reiniciar, pero el desarrollador lo descarta para acotar el
    alcance.
  - Número de tarjeta en el contrato: lleva datos de tarjeta al backend;
    descartado.
  - Campo de tarjeta con tokenizador simulado en el frontend: realista, pero
    añade código sin RF que lo exija.
  - Variable de entorno sin token en el contrato: integrar una pasarela real
    obligaría a cambiar la API, el frontend y la colección de Postman.
- **Justificación:** el contrato queda listo para una pasarela real (solo
  cambian la clase del proveedor y el punto del frontend que obtiene el token)
  con el mínimo código de simulación.
- **Consecuencias:** spec ajustada (RF-38, RF-44, RF-45, RF-59 y un supuesto).
  Mostrar aprobación, rechazo y falla en la demo exige cambiar la variable y
  reiniciar el backend; la colección de Postman no puede provocar un rechazo
  por sí sola.
- **Riesgos:** si el backend se despliega con un modo distinto de `approve`
  por error, todas las compras se rechazan; se documenta en `.env.example`.
- **Implementación:** parcial en T17 (2026-12-09). La interfaz
  `PaymentGateway.charge` (monto, moneda, referencia, clave de idempotencia
  y token; `APPROVED` o `DECLINED`) ya estaba desde T12. `SimulatedPaymentGateway`
  lee `PAYMENT_SIMULATION_MODE` en cada cobro (`decline` rechaza, `fail`
  lanza un error inmediato y cualquier otro valor, incluido el ausente o
  `approve`, aprueba) e ignora
  el cuerpo del cobro, incluido el token. `AppModule.register` inyecta esa
  clase; las pruebas pueden sustituir el token `PAYMENT_GATEWAY`. El servicio
  de compra, la huella del token y el tiempo límite siguen pendientes.
- **Evidencia de validación:** T17, unitaria, código 0: `RF-45: aprueba por
  defecto`, `RF-44: rechaza en modo decline`, `RF-59: lanza error en modo
  fail`. `npm test` salió con código 0 (backend 38/38, frontend 5/5).

### DEC-019: Contratos de la API

- **Estado:** Aprobada
- **Fecha:** 2026-12-08
- **Requisitos relacionados:** RF-1 a RF-7, RF-11 a RF-36, RF-47 a RF-54,
  RF-60, RF-62 a RF-67, RF-70; DEC-003, DEC-007, DEC-011, DEC-013, DEC-016,
  DEC-017, DEC-018.
- **Contexto:** el enunciado (§3.2) pide endpoints de consulta de viajes y
  disponibilidad, registro y consulta de compra, con validación y códigos HTTP
  acordes.
- **Decisión:**
  - Rutas con prefijo `/api`: `GET /origins`, `GET /destinations?origin=`,
    `GET /trips?origin=&destination=&date=YYYY-MM-DD`, `GET /trips/:tripId`,
    `POST /web/purchases`, `POST /pos/purchases`, `GET /purchases/:folio`.
  - Lugares por nombre exacto (no UUID), para que un lugar inexistente
    devuelva lista vacía (RF-49).
  - Clave de idempotencia en el encabezado `Idempotency-Key` (8 a 64
    caracteres: letras, dígitos, `-`, `_`); queda fuera de la huella.
  - Cuerpo de compra: `tripId`, `contact { name, email }`,
    `items [{ ticketTypeId, quantity, passengerNames[] }]`,
    `payment { token }`.
  - Códigos: 201 para compra *confirmada* o *rechazada* (RF-54); un reintento
    idempotente devuelve el mismo código y la misma compra; 400
    `VALIDATION_ERROR`; 404 `TRIP_NOT_FOUND` / `PURCHASE_NOT_FOUND`; 409
    `TRIP_DEPARTED`, `INSUFFICIENT_CAPACITY`, `IDEMPOTENCY_KEY_REUSED`,
    `IDEMPOTENCY_IN_PROGRESS`; 500 `INTERNAL_ERROR`.
  - Cuerpo de error `{ "error": { "code", "message", "details"? } }`.
  - Un `tripId` o folio mal formado en la ruta responde 404, igual que uno
    inexistente, para no revelar el formato válido; `GET /destinations` sin
    `origin` responde 400 (Plan, revisión 2026-12-09).
  - Importes en centavos enteros; hora de salida en ISO 8601 con el desfase
    del origen más `originTimezone`; correo de contacto siempre enmascarado.
- **Alternativas consideradas:**
  - Lugares por UUID: "Marte" respondería 400 y contradiría RF-49.
  - Clave en el cuerpo: se aparta de la convención (Stripe, IETF) y obliga a
    excluirla de la huella.
  - Solo lista de pasajeros sin cantidades: compacta, pero obliga a
    reinterpretar RF-19, RF-20 y RF-63.
  - 402 para pago rechazado: reservado en HTTP y tratado como error por los
    clientes, contra RF-54.
  - 422 para viaje salido o clave reutilizada: defendible, pero RF-30 pide
    conflicto y se mantiene una sola convención.
  - Pesos con decimales, hora en UTC o correo completo al crear: más
    conversiones o formatos inconsistentes sin RF que lo pida.
- **Justificación:** sigue convenciones reconocibles (REST para colecciones,
  `Idempotency-Key`, rechazo de pago como resultado de negocio) y respeta la
  letra de la spec; la redundancia entre cantidad y nombres es la que exige
  RF-19.
- **Consecuencias:** el frontend formatea importes y no convierte horas. Los
  códigos de error se comparten con el módulo de textos del frontend
  (DEC-012).
- **Riesgos:** comparación exacta de nombres de lugar (DEC-011); el catálogo
  de códigos debe mantenerse sincronizado (DEC-013).
- **Implementación:** parcial en T12, T13 y T14 (2026-12-09). El filtro global
  responde `{ "error": { "code", "message", "details"? } }`. T13 añade
  `GET /origins` y `GET /destinations?origin=` (400 `VALIDATION_ERROR` si
  falta `origin`). T14 añade `GET /trips`: 400 `VALIDATION_ERROR` si falta un
  parámetro o la fecha no es de calendario, y 200 con lista vacía si no hay
  coincidencias. T15 devuelve `TripSummary`: `id`, `origin`, `destination`,
  `originTimezone`, `departureAt` con el desfase del origen, `soldOut` y
  `ticketTypes` (`id`, `name`, `priceCents`, `available`), sin
  `maxTicketsPerPurchase`. `GET /trips/:tripId` sigue en T16. El resto de
  rutas del contrato sigue pendiente.
- **Evidencia de validación:** T12 comprobó 400 `VALIDATION_ERROR`, 404
  `NOT_FOUND` en una ruta inexistente, 500 `INTERNAL_ERROR` sin traza en el
  cuerpo y, en unitaria, un `DomainError` 409 `INSUFFICIENT_CAPACITY`. T13
  comprobó el 400 de `GET /destinations` sin `origin` y con `origin` vacío.
  T14 comprobó el 400 de `GET /trips` y la lista vacía. T15 comprobó tipos con
  precio y disponibles, `soldOut` solo si ningún tipo tiene lugares, el caso
  mixto y la hora con desfase. No se ejercitaron el detalle del viaje ni los
  endpoints de compra.

### DEC-020: Parámetros operativos de la compra

- **Estado:** Aprobada
- **Fecha:** 2026-12-09
- **Requisitos relacionados:** RF-13, RF-53, RF-56, RF-57, RF-58, RF-59; RNF-4;
  DEC-008, DEC-014, DEC-015, DEC-016, DEC-018.
- **Contexto:** DEC-015, DEC-016 y DEC-018 dejaron para el Plan el tiempo
  límite del pago, el comportamiento del modo de falla, el barrido de compras
  *PENDING* y la generación del folio.
- **Decisión:**
  - Tiempo límite del pago: 5 s, configurable con `PAYMENT_TIMEOUT_MS`.
  - El modo `fail` del simulador lanza un error técnico inmediato; el
    *timeout* se prueba con un proveedor falso que nunca responde.
  - Barrido solo al arrancar el backend: compras *PENDING* con más de tiempo
    límite + 30 s; devuelve sus lugares y las borra.
  - Folio con `crypto.randomInt` sobre un alfabeto de 31 caracteres; ante
    colisión con la restricción única, hasta 3 reintentos y después error 500.
- **Alternativas consideradas:**
  - Sin tiempo límite: lugares retenidos indefinidamente si la pasarela se
    cuelga.
  - Modo `fail` como *timeout*: cada demostración tardaría 5 s.
  - Barrido periódico: con el proceso vivo el tiempo límite ya cierra toda
    compra; añadiría una tarea programada sin cubrir casos nuevos.
  - `Math.random` para el folio: predecible, y el folio es la única
    protección de la consulta.
- **Justificación:** cubren las dos formas de falla técnica (error y
  *timeout*) y la caída del proceso sin infraestructura adicional;
  `crypto.randomInt` viene con Node.js.
- **Consecuencias:** `.env.example` documenta `PAYMENT_TIMEOUT_MS`. Las pruebas
  usan un tiempo límite de milisegundos.
- **Riesgos:** con varias instancias, el margen de 30 s es la única protección
  contra borrar una compra en cobro de otra instancia; se asume una sola
  instancia.
- **Implementación:** parcial en T17 (2026-12-09). El modo `fail` del
  simulador lanza un error técnico inmediato. El tiempo límite, el barrido
  al arrancar y el folio siguen pendientes.
- **Evidencia de validación:** T17, unitaria: `RF-59: lanza error en modo
  fail`. El tiempo límite y el barrido no están probados.

### DEC-021: Estrategia de pruebas

- **Estado:** Aprobada
- **Fecha:** 2026-12-09
- **Requisitos relacionados:** todos los RF `[Obligatorio]`; RNF-1, RNF-2;
  constitución puntos 4 y 8; DEC-016, DEC-018.
- **Contexto:** la constitución exige TDD, una prueba o verificación por RF
  obligatorio, una prueba de concurrencia y una sola E2E.
- **Decisión:**
  - `src/backend/test/unit`: Jest para lógica pura del backend (folio,
    máscara de correo, huella, total, proveedor simulado). El rango de fecha
    local se prueba en integración porque lo calcula PostgreSQL (DEC-022).
  - `src/frontend/test/unit`: Jest con React Testing Library para reglas de
    la interfaz (RF-39, RF-40, RF-42, RF-55, RF-61, RF-68, RF-69).
  - `src/backend/test/integration`: Jest con Supertest contra la aplicación
    NestJS y PostgreSQL real (base `tickets_test`, limpiada antes de cada
    archivo).
  - `src/backend/test/concurrency`: compras simultáneas por ambos canales sobre un cupo
    pequeño y solicitudes simultáneas con la misma clave, contra PostgreSQL
    real.
  - `tests/e2e`: una sola prueba Playwright del flujo principal.
  - Las pruebas inyectan un proveedor de pago falso por caso.
- **Alternativas consideradas:**
  - Base simulada o SQLite en integración: no reproduce los `CHECK`, la
    actualización condicional ni los bloqueos de fila; la prueba de cupo
    demostraría algo falso.
  - Vitest para el frontend: más rápido, pero un segundo ejecutor y otra
    configuración.
  - Verificación manual de las reglas de interfaz: más barata de escribir,
    pero no repetible.
- **Justificación:** la integridad del cupo solo se demuestra contra el motor
  real; un solo ejecutor simplifica configuración y comandos.
- **Consecuencias:** la suite de integración y concurrencia necesita
  PostgreSQL levantado (Docker).
- **Riesgos:** las pruebas contra base real son más lentas y deben limpiar
  datos para no depender del orden.
- **Implementación:** parcial en T9 (2026-12-09). Los proyectos Jest de
  integración y concurrencia apuntan a `DATABASE_URL_TEST` (`tickets_test`),
  aplican las migraciones, vacían las tablas de negocio antes de cada archivo
  y arrancan la aplicación con Supertest. La fábrica acepta un proveedor de
  pago en el token `PAYMENT_GATEWAY`. T17 añadió las unitarias del simulador
  (`RF-44`, `RF-45`, `RF-59`). T33 añadió las unitarias de la página de
  búsqueda con React Testing Library (`RF-68`, `RF-50` y la búsqueda de
  `RF-40`). El resto de las pruebas de cada RF sigue en su tarea. La E2E
  sigue en T39.
- **Evidencia de validación:** T9 ejecutó `npm test` con código 0. La prueba
  de humo comprobó `GET /api` y que la conexión de la aplicación es
  `tickets_test` (backend 2/2, frontend 5/5). T33 ejecutó `npm test` con
  código 0 (backend 24 suites y 90/90; frontend 3 suites y 11/11) tras
  restaurar la rotura de DEC-023. El resto de esta decisión no está
  validado.

### DEC-022: Estructura, herramientas y ejecución local

- **Estado:** Aprobada
- **Fecha:** 2026-12-09
- **Requisitos relacionados:** RF-1, RF-3, RF-6 (zona horaria); constitución
  puntos 1, 2, 9 y 11; enunciado §4 (instrucciones de ejecución local);
  DEC-001, DEC-009, DEC-021.
- **Contexto:** hay que fijar cómo se organiza el repositorio, qué
  dependencias se añaden y cómo se ejecuta el proyecto, tanto para evaluarlo
  como para desarrollarlo.
- **Decisión:**
  - npm workspaces (`src/backend`, `src/frontend`); `tsconfig.base.json`
    común y un `tsconfig.json` y una configuración de Jest por paquete;
    Playwright en la raíz; colección de Postman en `docs/postman/`.
  - Dos modos de ejecución: `docker compose up --build` levanta PostgreSQL,
    backend y frontend (evaluación); `docker compose up -d db` más
    `npm run dev` para desarrollar con recarga en caliente. Las direcciones
    entre piezas salen de variables de entorno.
  - Las páginas son componentes de cliente; `lib/api` llama a `/api` desde el
    navegador y Next.js lo reenvía al backend (`rewrites` con `BACKEND_URL`),
    sin CORS; en Docker `BACKEND_URL` se pasa al construir. Solo se reenvían
    las rutas públicas de la web; `/api/pos/*` no.
  - En Docker Compose el backend se publica solo en `127.0.0.1:3001` (lo usa
    la colección del cajero); el único servicio expuesto es el frontend.
  - El backend, al arrancar en Docker, aplica migraciones, carga el seed solo
    si la base está vacía, ejecuta el barrido de *PENDING* y escucha.
  - Seed con fechas relativas al momento de carga, con Mérida y Campeche
    (`America/Merida`) y Cancún (`America/Cancun`) como lugares; detalle en el
    plan (§3.1). `npm run db:reset` lo recarga con fechas actuales.
  - Base `tickets_test` creada por un script de inicio de PostgreSQL.
  - Dependencias: `class-validator` y `class-transformer` (validación en el
    borde); sin librería de fechas: PostgreSQL convierte el día local con
    `AT TIME ZONE` y `Intl` formatea la hora con el desfase del origen. ESLint
    (`typescript-eslint`) y Prettier. Jest, `ts-jest`, Supertest, React
    Testing Library y Playwright.
  - Versiones: Node 24 LTS, TypeScript 5, NestJS 11, Next.js con React 19,
    Tailwind CSS 4, Prisma y PostgreSQL 17; las exactas se fijan en la tarea
    de arranque.
- **Alternativas consideradas:**
  - Llamadas desde el servidor de Next.js (componentes de servidor y *Server
    Actions*): no ocultan más el backend (las *Server Actions* también son
    endpoints públicos), obligan a pasar la clave de idempotencia del
    navegador a la acción y complican el prototipo con mocks.
  - Solo PostgreSQL en Docker: más cómodo para desarrollar, pero exige a quien
    evalúa instalar Node y seguir varios pasos, y contradice la constitución
    (punto 1). Se conserva como modo de desarrollo.
  - CORS entre frontend y backend: más configuración y orígenes que mantener.
  - Luxon o date-fns-tz: una dependencia para lo que PostgreSQL e `Intl` ya
    resuelven.
  - Zod: válido, pero fuera de la convención de NestJS.
  - pnpm, Nx o Turborepo: herramientas extra sin necesidad para dos paquetes.
- **Justificación:** un solo comando reproducible para evaluar, recarga rápida
  para desarrollar y el mínimo de dependencias.
- **Consecuencias:** dos Dockerfiles cortos. La búsqueda por fecha usa una
  consulta parametrizada (`$queryRaw`), y la prueba del rango cerca de la
  medianoche pasa a integración (DEC-021).
- **Riesgos:** olvidar `BACKEND_URL` al construir el frontend en Docker;
  conflicto con un PostgreSQL local en el puerto 5432 (puerto configurable).
- **Implementación:** parcial en T1 (2026-12-09). Quedaron fijadas las
  versiones: Node.js 24 (`engines` `>=24 <25`), TypeScript 5.9.3, NestJS
  11.2.12 (CLI 11.0.24), Next.js 16.5.1, React 19.3.1, Tailwind CSS 4.3.5,
  Prisma 6.19.3, PostgreSQL 17.12, ESLint 10.16.0 con typescript-eslint
  8.75.0, Prettier 3.10.2, Jest 30.5.2, ts-jest 29.4.15, Supertest 7.3.2,
  `@types/supertest` 7.2.1 (Supertest 7.3.2 no publica tipos) y Playwright
  1.65.2. T12 instaló `class-validator` 0.15.1 y `class-transformer` 0.5.1,
  ya previstos en esta decisión. T33 instaló `@testing-library/react` 16.3.3
  y `@testing-library/dom` 10.4.2, ya previstos en esta decisión.
  TypeScript se queda en la línea 5 porque DEC-022 la fija y typescript-eslint
  8 exige `<6.1`. NestJS se queda en 11, no en 12. Prisma se queda en 6.19.3:
  Prisma 7 exige un adaptador de driver y mueve la URL a `prisma.config.ts`,
  y el plan usa el cliente clásico con `url = env("DATABASE_URL")`. Prisma 8
  sigue en release candidate. El esqueleto (workspaces, `strict`, Nest en
  `:3001` con prefijo `/api`, Next en `:3000`, Compose solo con `db` y
  Playwright sin prueba E2E) está en el repositorio. T8 añadió los modelos y
  dejó verificada `npm run db:migrate` (migración `20261209182838_init`).
  T9 montó `src/database/init/create-test-db.sql` en el servicio `db` y dejó
  `tickets_test` creada y migrada. En un volumen que ya existe, Docker no
  repite el script de inicio; el arranque de Jest ejecuta el mismo archivo si
  la base falta. T10 aplicó `20261209185327_check_constraints` con el mismo
  `npm run db:migrate` en desarrollo y con `prisma migrate deploy` en el
  arranque de Jest. T11 dejó `npm run db:seed` y `npm run db:reset`
  verificados contra `tickets`. T32 (2026-12-09) reenvía las rutas públicas
  con `BACKEND_URL` y sustituyó los mocks de `lib/api` por `fetch` relativo
  a `/api`. T36 (2026-12-09) añadió `src/backend/Dockerfile`,
  `src/frontend/Dockerfile` y los servicios `backend` y `frontend`. El
  frontend se construye con `BACKEND_URL=http://backend:3001`. El backend se
  publica solo en `127.0.0.1:3001`. Al arrancar ejecuta `prisma migrate
  deploy`, `src/database/seed.ts` (solo si la base está vacía) y el proceso
  de Nest, que barre las compras *PENDING* en `onApplicationBootstrap` antes
  de escuchar. La imagen del backend instala `openssl` porque el motor de
  Prisma lo necesita en `node:24-bookworm-slim`. `next build` no typecheckea
  `src/frontend/test`: ese directorio quedó fuera del `tsconfig` de la app
  y Jest sigue usando `tsconfig.spec.json`. `npm run test:e2e` sigue en T39.
- **Evidencia de validación:** T1 verificó `npm install`, `docker compose up
  -d db`, `npm run dev`, `npm test` (sin pruebas, código 0), `npm run lint` y
  `npm run format:check`. T8 verificó `npm run db:migrate` y que el backend
  arranca conectado a PostgreSQL. T9 verificó que, con la base en marcha,
  `npm test` crea o reutiliza `tickets_test` y pasa la prueba de humo. T10
  verificó que `npm run db:migrate` aplica también
  `20261209185327_check_constraints` y que el arranque de Jest la aplica en
  `tickets_test`. T11 verificó `npm run db:seed` y `npm run db:reset` contra
  `tickets` (código 0). T32 verificó el reenvío: `GET
  http://localhost:3000/api/origins` respondió 200 con el JSON del backend y
  `POST /api/pos/purchases` en el puerto 3000 respondió 404 de Next.js. La
  búsqueda con `npm run dev` mostró los viajes del seed. T36 verificó
  `docker compose up --build`: la primera ejecución salió con código 1 y la
  segunda sigue en primer plano, con el backend healthy en `127.0.0.1:3001`
  y el frontend en `:3000`. Sobre el volumen ya sembrado no recargó el seed.
  En el navegador, Mérida → Cancún el 2026-12-10 mostró los viajes del seed.
  No se usó un volumen vacío. `test:e2e` sigue sin validar.

### DEC-023: Rojo por rotura deliberada del código cuando el comportamiento ya existe

- **Estado:** Aprobada
- **Fecha:** 2026-12-09
- **Requisitos relacionados:** constitución punto 8 (TDD); DEC-021; tareas
  T31, T33, T34, T35 y T39 de `specs/001-venta-boletos/tasks.md`; RF-27,
  RF-31, RF-39, RF-40, RF-42, RF-50, RF-55, RF-61, RF-68, RF-69, RNF-1.
- **Contexto:** el orden SDD pone el prototipo antes de las pruebas del
  frontend, la prueba de concurrencia llega cuando el apartado de cupo ya
  está implementado y la E2E se escribe con el flujo completo. En esos casos
  la prueba nueva pasa sin haber fallado nunca, y no hay evidencia de que
  detecte un defecto.
- **Decisión:** en esas tareas el rojo se demuestra rompiendo a propósito el
  **código de producción** (nunca la prueba): se introduce el defecto que la
  prueba dice cubrir (p. ej. quitar `available >= n` del `UPDATE`
  condicional, quitar el `min` de la fecha, no mostrar el folio); la prueba
  debe fallar por la aserción de su RF; se restaura el código y la suite
  vuelve a verde. La evidencia registra la rotura, el mensaje del fallo y la
  restauración; la rotura no se versiona. En el resto de las tareas el rojo
  sale de escribir la prueba antes del código.
- **Alternativas consideradas:**
  - Alterar la prueba (p. ej. invertir una aserción): solo demuestra que la
    prueba alterada falla, no que la original detecta un defecto real.
  - Aceptar la prueba sin rojo: no hay evidencia de que pueda fallar.
  - Escribir las pruebas del frontend antes del prototipo: contradice el
    orden SDD aprobado (Prototipo antes de Implementación).
  - Pruebas de mutación automatizadas: una herramienta más sin necesidad para
    pocos casos.
- **Justificación:** conserva el propósito del rojo (la prueba falla cuando
  el comportamiento es incorrecto) sin cambiar el orden de las fases.
- **Consecuencias:** cada una de esas tareas añade un paso manual de rotura y
  restauración a su evidencia.
- **Riesgos:** dejar la rotura en el código por descuido; lo cubre el paso de
  restaurar y volver a ejecutar la suite en verde antes de cerrar la tarea.
- **Implementación:** parcial en T33 (2026-12-09). En
  `src/frontend/app/page.tsx` se vació `min`, se fijaron los destinos sin
  usar la respuesta del origen y se quitó `!searching` de `canSearch`. Las
  tres pruebas de la página de búsqueda fallaron por su aserción y se
  restauró el archivo. T31 ya había aplicado la misma convención al `UPDATE`
  condicional. T34, T35 y T39 siguen pendientes.
- **Evidencia de validación:** T33, con la rotura: `RF-68` esperaba `min`
  `2026-12-09` y recibió `""`; `RF-50` esperaba solo Campeche y Cancún para
  Mérida y recibió también Mérida; `RF-40` esperaba el botón deshabilitado y
  recibió `disabled` false (`npm test -w frontend -- --testPathPatterns
  search-page --runInBand`, código 1, 3/3). Tras restaurar, `npm test` salió
  con código 0 (backend 90/90, frontend 11/11). `git diff` de la página
  quedó vacío.

## 5. Flujo de operaciones críticas

Planeado (no implementado). Registro de una compra (diagrama en el plan, §5):

1. El controlador del canal valida la entrada y fija el canal.
2. El servicio busca una compra con ese canal y esa clave: con la misma
   huella devuelve la original; con otra huella, conflicto; en *PENDING*,
   conflicto en curso.
3. Valida viaje existente, no salido, tipos del viaje y máximo por compra.
4. Transacción 1: descuenta cada tipo con actualización condicional (en orden
   de id) e inserta la compra *PENDING* con su detalle; si un tipo no alcanza,
   revierte y responde cupo insuficiente sin cobrar.
5. Cobra fuera de transacción, con tiempo límite.
6. Transacción 2: *confirmada* con boletos, o *rechazada* devolviendo lugares.
7. Al arrancar, el barrido libera compras *PENDING* abandonadas.

## 6. Riesgos y limitaciones

- Contador derivable de los boletos; prueba del invariante (DEC-016).
- Barrido de una compra cuyo cobro sí se aprobó; imposible con el simulador,
  se asume una sola instancia (DEC-016, DEC-020).
- Conversiones de zona horaria (DEC-009).
- Catálogo de códigos de error duplicado entre backend y frontend (DEC-013).
- `BACKEND_URL` al construir el frontend en Docker (DEC-022).
- Sin autenticación: canal no confiable y folio como única protección
  (DEC-003, DEC-008).
- Mostrar los tres resultados de pago en la demo exige reiniciar el backend
  (DEC-018).

## 7. Decisiones postergadas

- **Autenticación (JWT) del cajero del punto de venta.** Postergada por decisión
  del desarrollador (2026-12-08). El enunciado no la exige y no mitiga el
  riesgo principal (sobreventa concurrente). En el canal web anónimo exigiría
  cuentas de cliente, y una clave fija en el navegador no protege nada. En
  lugar de autenticar, cada compra registra su canal de venta (web o punto de
  venta) según el controlador que la recibe (DEC-003), y ese requisito se
  definirá en la Spec. En una siguiente iteración:
  JWT solo para el cajero (usuario sembrado, endpoint de login y guard en las
  rutas del punto de venta).
- **Conciliación de cobros ambiguos.** Postergada (2026-12-08): estado
  "pendiente de verificación", reintentos idempotentes hacia la pasarela,
  consulta o *webhook* del estado del cobro y conciliación diaria (DEC-015).
- **Límite de frecuencia de peticiones.** Postergado (2026-12-08): mitigaría la
  prueba masiva de folios en la consulta pública (DEC-008).
- **Caducidad de las claves de idempotencia.** Postergada (2026-12-08): en
  producción suelen durar unas 24 horas; sin volumen no se justifica (DEC-007).
- **Internacionalización (i18n).** Postergada (2026-12-08): ningún RF pide otro
  idioma. Los textos ya quedan centralizados (DEC-012), así que la migración a
  una librería de i18n sería mecánica.

## 8. Historial de cambios

- 2026-12-08: registro inicial tras aprobar la Constitución (DEC-001, DEC-002).
- 2026-12-08: autenticación JWT postergada; se registrará el canal de venta.
- 2026-12-08: DEC-003, un controlador por canal sobre un único servicio de compra.
- 2026-12-08: spec 001 aprobada; DEC-004 a DEC-013 e i18n postergada.
- 2026-12-08: Clarificación; precisiones en DEC-004, DEC-007 y DEC-008; DEC-014
  y DEC-015; conciliación, límite de frecuencia y caducidad de claves
  postergados.
- 2026-12-08: spec 001 aprobada tras la Clarificación (RF-1 a RF-69).
- 2026-12-08: Plan; DEC-016 (apartado por actualización condicional y compra
  interna *PENDING*); DEC-002 y DEC-014 la referencian.
- 2026-12-08: spec ajustada en el Plan (RF-52 precisado, RF-70 añadido);
  DEC-007 y DEC-016 actualizadas.
- 2026-12-08: DEC-017, modelo de datos.
- 2026-12-08: DEC-018 reemplaza a DEC-010 (modo de pago simulado por
  configuración, token en el contrato); spec ajustada (RF-38, RF-44, RF-45,
  RF-59); DEC-007 y DEC-015 actualizadas.
- 2026-12-08: DEC-019, contratos de la API.
- 2026-12-09: DEC-020, parámetros operativos; corregido el número de folios
  posibles en DEC-008 (31⁸ ≈ 853 mil millones).
- 2026-12-09: DEC-021, estrategia de pruebas.
- 2026-12-09: enmienda de la constitución (puntos 2 y 4), `AGENTS.md` y
  DEC-001: pruebas dentro de cada paquete; la E2E sigue en `tests/e2e`.
  DEC-002, DEC-003 y DEC-021 actualizadas.
- 2026-12-09: DEC-022, estructura, herramientas y ejecución local; plan 001
  aprobado; secciones 2, 5 y 6 completadas como planeadas.
- 2026-12-09: revisión del plan: identificadores mal formados → 404 y
  `/destinations` sin origen → 400 (DEC-019); reglas de la huella (DEC-007);
  normalización de nombres en mayúsculas y correo en minúsculas (DEC-008,
  RF-65 ampliado); contenido del seed con Mérida, Campeche y Cancún (DEC-022).
- 2026-12-09: llamadas del frontend desde el navegador vía reenvío, solo rutas
  públicas, backend publicado en `127.0.0.1` (DEC-022; mitigación en DEC-003).
- 2026-12-09: Tareas; DEC-023, rojo por rotura deliberada del código cuando el
  comportamiento ya existe.
- 2026-12-09: T1, arranque. DEC-022 parcialmente implementada; versiones
  exactas registradas en su implementación. Prisma 6.19.3, no 7: el plan
  mantiene el cliente clásico y la URL en el esquema.
- 2026-12-09: T8, esquema Prisma y migración inicial. DEC-017 queda con la
  estructura en la base, sin los `CHECK`. DEC-022: `npm run db:migrate`
  verificado.
- 2026-12-09: T10, restricciones `CHECK` en
  `20261209185327_check_constraints`. DEC-016 y DEC-017 quedan con esos
  `CHECK` en la base. El apartado condicional sigue pendiente.
- 2026-12-09: T11, seed con fechas relativas y `db:reset`. DEC-017 y DEC-022
  quedan con el catálogo del plan (§3.1) en `src/database/seed.ts`. La huella
  de compra y el apartado condicional siguen pendientes.
- 2026-12-09: T12, errores uniformes y validación global. DEC-013 y DEC-019
  quedan con el catálogo, `DomainError` y el filtro en el backend. DEC-022:
  `class-validator` 0.15.1 y `class-transformer` 0.5.1. Una ruta inexistente
  usa `NOT_FOUND`.
- 2026-12-09: T14, búsqueda de viajes por día local. DEC-009 queda con el
  filtro por la zona del origen y la exclusión de viajes ya salidos. DEC-011
  y DEC-019 quedan con `GET /trips` (400 si la fecha es inválida; lista vacía
  sin coincidencias). La forma `TripSummary` y el detalle siguen pendientes.
- 2026-12-09: T15, forma del resultado de búsqueda. DEC-009 queda con
  `departureAt` en ISO 8601 y el desfase del origen vía `Intl` en `GET /trips`.
  DEC-019 queda con `TripSummary`. El detalle sigue en T16.
- 2026-12-09: T17, pasarela simulada. DEC-018 queda con
  `SimulatedPaymentGateway` y `PAYMENT_SIMULATION_MODE`. DEC-020: el modo
  `fail` lanza un error inmediato. El servicio de compra, el tiempo límite
  y el barrido siguen pendientes.
- 2026-12-09: T32, cliente HTTP y reenvío. DEC-022 queda con el reenvío de
  las rutas públicas mediante `BACKEND_URL`. Los Dockerfiles siguen
  pendientes.
- 2026-12-09: T33, unitarias de la página de búsqueda. DEC-021 queda con
  esas pruebas. DEC-022: `@testing-library/react` 16.3.3 y
  `@testing-library/dom` 10.4.2. DEC-023 queda parcial: rotura restaurada de
  `min`, destinos y botón de búsqueda. T34, T35 y T39 siguen pendientes.
- 2026-12-09: T36, Compose completo. DEC-022 queda con los Dockerfiles, el
  backend solo en `127.0.0.1:3001` y `BACKEND_URL=http://backend:3001` al
  construir el frontend. La búsqueda del stack mostró el seed. `test:e2e`
  sigue en T39.
