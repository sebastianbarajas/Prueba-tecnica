# Validación 001 — Venta de boletos de viaje con cupo limitado

> Matriz de `specs/001-venta-boletos/spec.md`. Se actualiza al cerrar cada
> tarea. Todos los RF de la spec son `[Obligatorio]`; los RNF se listan con la
> misma prioridad porque la constitución y la spec los exigen en esta entrega.
> T1 (arranque) no cubre ningún requisito. T2 cubre RF-42 y RNF-3. T3 cubre
> la búsqueda en la interfaz (RF-4, RF-5, RF-37, RF-40, RF-49, RF-50 y RF-68).
> T4 cubre la compra en la interfaz (RF-38, RF-39, RF-61 y la parte de compra
> de RF-40). T5 cubre el resultado en la interfaz (RF-41, RF-55, RF-69 y los
> mensajes de RF-42 en la pantalla de compra). La clave nueva de RF-69 queda
> en T32, las pruebas de pantalla de RF-42, RF-55 y RF-69 en T35, y la E2E
> de RF-41 en T39. T6 cubre la consulta por folio en la interfaz (RF-43,
> RF-32, RF-33, RF-34 y la parte de consulta de RF-40). La integración de
> RF-32, RF-33 y RF-34 queda en T29, y la E2E de RF-43 en T39. T7 recorre
> de principio a fin la interfaz ya cubierta por T3–T6 (RF-37 a RF-43,
> RF-50, RF-55, RF-61, RF-68 y RF-69) y no adelanta las pruebas de T32, T33,
> T34, T35 ni T39. T8 cubre solo la estructura en la base de RF-8, RF-10,
> RF-13, RF-17 y RF-67 (tablas, enums, unicidad, índices y el máximo por
> defecto). Los `CHECK` de RF-8 quedan en T10, el seed de RF-8 y RF-10 en
> T11, el máximo en la respuesta en T16, la generación del folio en T18, el
> reintento por colisión en T26, el canal fijado por la ruta en T22 y el
> comportamiento de RF-67 en T27. T9 no cubre ningún RF: deja el entorno de
> integración y concurrencia (`tickets_test`, migraciones, limpieza por
> archivo y fábrica de la aplicación) y la prueba de humo. T10 añade la
> migración `20261209185327_check_constraints`: rechaza precio o capacidad en
> cero (RF-8), `available` negativo o mayor que `capacity` (RF-27) y deja esa
> red de seguridad para RNF-1. La prueba de concurrencia de RF-27 y RNF-1
> queda en T31, y el seed de RF-8 en T11. En la misma migración quedaron
> probados, sin RF propio, origen distinto de destino,
> `maxTicketsPerPurchase > 0` y `quantity > 0`. T11 carga el seed del plan
> (§3.1): cada viaje sembrado tiene al menos un tipo (RF-8), el máximo
> sembrado es 10 (RF-10), el viaje agotado trae compras confirmadas que
> cubren el cupo (RF-5) y hay un viaje que sale en dos horas y otro que ya
> salió (RF-3). La exclusión del viaje salido en la búsqueda sigue en T14,
> la marca de agotado en la API en T15 y el máximo en la respuesta del
> detalle en T16. `npm run db:seed` y `npm run db:reset` quedaron verificados
> contra la base `tickets`. T12 deja el filtro global y el `ValidationPipe`:
> un error inesperado responde 500 `INTERNAL_ERROR` y una ruta inexistente
> responde 404 `NOT_FOUND`, con cuerpo uniforme y sin traza (RF-35). La
> validación global responde 400 `VALIDATION_ERROR` en español (base de
> RF-2). El rechazo de la búsqueda por parámetro faltante o fecha inválida
> sigue en T14. Un `DomainError` de ejemplo (`INSUFFICIENT_CAPACITY`) sale
> con el mismo cuerpo; los rechazos de compra que lancen esos códigos siguen
> en sus tareas. T13 expone `GET /origins` y `GET /destinations?origin=`
> (RF-47, RF-48): entran los lugares con al menos un viaje futuro, aunque
> esté agotado; si falta `origin` responde 400 `VALIDATION_ERROR`; un origen
> inexistente o sin viajes futuros responde 200 y lista vacía. T13 dejó
> `GET /trips` para T14, la marca de agotado para T15 y el máximo del detalle
> para T16. T14 expone
> `GET /trips?origin=&destination=&date=`. El día se interpreta en la zona del
> origen (RF-1): Mérida → Cancún a las 23:30 hora de Mérida (00:30 del día
> siguiente en Cancún) entra en el día de Mérida y no en el siguiente. Falta
> un parámetro, está vacío o la fecha no es de calendario: 400
> `VALIDATION_ERROR` (resto de RF-2). Un viaje ya salido no entra aunque su
> día local sea el buscado (RF-3). Sin coincidencias, con lugar inexistente o
> con fecha pasada responde 200 y `[]` (RF-49 en la API). Al cerrar T14 cada
> elemento era `{ id }`. T15 completa `TripSummary` en esa misma búsqueda:
> `origin`, `destination`, `originTimezone`, `departureAt` en ISO 8601 con el
> desfase del origen vía `Intl` (Mérida `T23:30:00-06:00`, Cancún
> `T09:15:00-05:00`), `soldOut` solo si ningún tipo tiene lugares, y
> `ticketTypes` con `id`, `name`, `priceCents` y `available` (RF-4, RF-5,
> RF-9 y el formato de hora de RF-6). Un viaje con generales en cero y
> preferentes libres no va marcado como agotado. No incluye
> `maxTicketsPerPurchase`. T16 expone `GET /trips/:tripId` con `TripDetail`:
> lo mismo que la búsqueda más `maxTicketsPerPurchase` 10 (default de la
> columna; la prueba no lo fija). La hora del detalle es la local del origen
> (`T23:30:00-06:00` en `America/Merida`). Un id inexistente o mal formado
> responde 404 `TRIP_NOT_FOUND`, mensaje «No se encontró el viaje.», sin
> traza. La búsqueda sigue sin el máximo. T17 cubre la pasarela simulada
> (RF-44, RF-45, RF-59): sin `PAYMENT_SIMULATION_MODE` o con `approve`,
> `charge` resuelve `APPROVED`; con `decline`, `DECLINED`; con `fail`, la
> promesa se rechaza. El tiempo límite y el registro de la compra rechazada
> siguen en T25. T18 cubre las utilidades de compra, todavía sin ruta:
> `generateFolio` con `crypto.randomInt` (RF-13: 8 mayúsculas de un alfabeto
> de 31, sin `0`, `O`, `1`, `I` ni `L`), `maskEmail` (RF-62:
> `sebastian@gmail.com` → `s***@gmail.com`), `normalizeFolio` (RF-60:
> `  k7xm4qpa  ` → `K7XM4QPA`) y `calculatePurchaseTotalCents` (RF-15:
> 2 × 65000 + 1 × 95000 = 225000). El reintento si el folio choca sigue en
> T26, la consulta con minúsculas y espacios en T29, y el total cobrado en
> una compra mixta en T22. T19 cubre la normalización de contacto, todavía
> sin DTO ni ruta: `normalizeName` recorta, reduce a uno los espacios
> internos, aplica NFC y pasa a mayúsculas (RF-65: ` ana   lópez ` →
> `ANA LÓPEZ`; las formas NFC y NFD de lópez quedan `LÓPEZ`; solo espacios →
> vacío) y `normalizeEmail` recorta y pasa a minúsculas
> (`  Ana@Example.COM  ` → `ana@example.com`). El DTO que las aplica antes de
> validar sigue en T21. T20 cubre la huella canónica, todavía sin ruta:
> `hashPurchaseRequest` devuelve el SHA-256 hex de un JSON con el viaje, el
> contacto normalizado, los ítems de cantidad distinta de 0 ordenados por id
> de tipo (el orden de los pasajeros se conserva) y el SHA-256 del token
> (RF-51, RF-46). Reordenar tipos, descartar un tipo en 0 o variar espacios,
> mayúsculas o NFC no cambia la huella; otro pasajero, el orden de los
> pasajeros, la cantidad, el token, el viaje o el contacto sí. La huella es
> de 64 hex y no contiene el token `tok_live_Secret-Payment-Token`. La
> compra que la persiste sigue en T22 y la comparación de reintentos en T27.
> T21 expone `POST /web/purchases` y `POST /pos/purchases`. El DTO normaliza
> nombres y correo antes de validar (RF-65) y rechaza con 400
> `VALIDATION_ERROR` y `details`: correo inválido (RF-18), pasajeros que no
> coinciden con la cantidad (RF-19), cantidad no entera (RF-20, solo el
> formato; el tipo de otro viaje sigue en T23), total de boletos en cero
> (RF-63), tipo repetido (RF-64), nombre de más de 100 caracteres (RF-66),
> clave de idempotencia ausente o con formato inválido (RF-28) y token
> ausente (RF-36). Un nombre o correo de solo espacios queda vacío y se
> rechaza. `PurchasesService` recibe canal, clave y DTO, y todavía no
> registra ni cobra. El cobro sigue en T22, la colisión de folio en T26 y
> la consulta en T29. No se inició T22. T22 cierra el camino feliz:
> `POST /web/purchases` y `POST /pos/purchases` responden 201 `Purchase`.
> La transacción 1 descuenta `available` con una actualización condicional
> por tipo, en orden de id, e inserta la compra `PENDING` con cantidad,
> precio del catálogo, folio, clave y `requestHash`. El cobro queda fuera
> de esa transacción. Si el proveedor aprueba, la transacción 2 pasa a
> `CONFIRMED` y crea un boleto por pasajero (RF-11, RF-12, RF-14). El total
> de 2 generales a 65000 y 1 preferente a 95000 es 225000 y es el monto que
> recibe el proveedor, en `MXN`, con el folio, la clave y el token (RF-15,
> RF-16). Durante ese cobro la fila sigue `PENDING`, con detalle y sin
> boletos. El canal lo fija la ruta aunque el cuerpo traiga el otro
> (RF-17). El disponible baja exactamente en los boletos de esa compra y,
> sumado a los confirmados del tipo, iguala la capacidad (RNF-2). La
> respuesta enmascara el correo; la fila guarda el correo normalizado y la
> huella, no el token. Un viaje ausente, un tipo que no es del viaje, un
> `UPDATE` sin filas o un cobro no aprobado siguen como error interno: el
> 400, el 404, el 409 y el `REJECTED` con lugares devueltos quedan en
> T23–T25. No hay reintento de folio (T26), idempotencia (T27) ni consulta
> (T29). El frontend sigue con mocks. No se inició T23. T23 cierra los
> rechazos que dependen de la base, antes de la transacción 1, en
> `POST /web/purchases`. Un tipo de otro viaje responde 400
> `VALIDATION_ERROR` con `items.0.ticketTypeId` y «no pertenece al viaje»
> (RF-20, la parte que T21 dejó fuera). Pedir 3 boletos en un viaje con
> `maxTicketsPerPurchase` 2 y capacidad 10 responde 400 con `items` y
> «excede el máximo por compra» (RF-21). El uuid
> `00000000-0000-4000-8000-000000000000` responde 404 `TRIP_NOT_FOUND`,
> «No se encontró el viaje.» (RF-22). Un viaje salido hace 2 horas responde
> 409 `TRIP_DEPARTED`, «El viaje ya salió.» (RF-23). En los cuatro no queda
> compra y no se cobra. En RF-20, RF-21 y RF-23 el disponible no cambia. El
> cuerpo no trae `stack`.
> T23 dejó el cupo insuficiente en T24, el pago rechazado en T25, la
> colisión de folio en T26, la idempotencia en T27 y la consulta en T29. El
> frontend seguía con mocks. No se inició T24. T24 cierra el cupo
> insuficiente dentro de la transacción 1: si el `UPDATE` condicional afecta
> 0 filas, la transacción se revierte y `POST /web/purchases` responde 409
> `INSUFFICIENT_CAPACITY`, «No hay cupo suficiente.», sin `stack`. Pedir 3
> generales cuando `available` es 2 no deja compra y el disponible sigue en
> 2 (RF-24). Una compra mixta de 1 general (hay 5) y 2 preferentes (hay 1)
> tampoco deja compra ni mueve el disponible de ningún tipo. Ese rechazo no
> llama al proveedor (RF-25): en otro viaje, pedir 3 cuando hay 2 deja igual
> el número de cobros. Con una compra web del último lugar en cobro
> (proveedor falso que no responde hasta soltar el cobro), la fila está
> `PENDING`, sin boletos y con `available` 0. Una compra del punto de venta
> por ese mismo lugar responde 409, sin registro y sin segundo cobro, y el
> disponible sigue en 0 (RF-56). Cuando el proveedor aprueba, la primera
> compra queda `CONFIRMED` con un boleto. El pago rechazado sigue en T25, la
> colisión de folio en T26, la idempotencia en T27, la consulta en T29 y las
> compras simultáneas en T31. El frontend sigue con mocks. No se inició T25.
> T25 cierra el pago no aprobado en la transacción 2 de `POST
> /web/purchases`. Si el proveedor responde `DECLINED`, la respuesta es 201
> con la compra `REJECTED`: folio, canal, viaje, contacto con el correo
> enmascarado, ítems y total, sin propiedad `tickets`, sin cuerpo `error` y
> sin `stack` (RF-26, RF-54). La fila queda `REJECTED` y sin boletos. En una
> compra mixta de 2 generales (había 8) y 1 preferente (había 4), durante el
> cobro el disponible ya es 6 y 3; al rechazar vuelve a 8 y 4, y la compra
> queda `REJECTED` sin boletos (RF-57). Si el proveedor lanza un error, pedir
> 2 generales con `available` 6 responde 201 `REJECTED` y el disponible sigue
> en 6. Si no responde y `PAYMENT_TIMEOUT_MS` vale 50, la respuesta llega en
> menos de 10 s, la compra queda `REJECTED`, el lugar se devuelve y un
> `APPROVED` posterior no la confirma ni emite boletos (RF-58). La colisión
> de folio sigue en T26, la idempotencia en T27, la consulta en T29 y el
> barrido de compras `PENDING` en T30. El frontend sigue con mocks. No se
> inició T26. T26 reintenta la transacción 1 cuando el folio choca con la
> restricción única: se genera otro, hasta 3 intentos (RF-13). Con el
> generador forzado a devolver primero `K7XM4QPA`, ya registrado, y luego
> `ABCDEFGH`, `POST /web/purchases` responde 201 `CONFIRMED` con
> `ABCDEFGH`. La compra previa conserva `K7XM4QPA`. El cobro usa el folio
> nuevo y el disponible baja 1, porque el intento que chocó se revirtió.
> La idempotencia sigue en T27, la consulta en T29 y el barrido de compras
> `PENDING` en T30. El frontend sigue con mocks. No se inició T27. T27 busca
> la compra por (canal, clave) antes de reservar. Si ya está `CONFIRMED` o
> `REJECTED` y la huella coincide, `POST /web/purchases` responde 201 con esa
> compra: mismo folio y mismo cuerpo, un solo cobro y sin volver a descontar
> (RF-29). El reintento de una compra `REJECTED` también devuelve esa compra,
> sin segundo cobro y sin mover el disponible. Si la huella no coincide (otro
> pasajero o otro token), responde 409 `IDEMPOTENCY_KEY_REUSED`, «La clave de
> idempotencia ya se usó con otros datos.», sin `stack`, sin segundo cobro y
> sin otra compra (RF-30, RF-51). La misma clave en `POST /web/purchases` y
> `POST /pos/purchases` registra dos compras `CONFIRMED` con folios distintos;
> el reintento de cada ruta devuelve la de su canal, hay dos cobros y el
> disponible baja 2 (RF-67). Una clave en `PENDING`, el choque al insertar y
> el reintento tras un error sin registro siguen en T28. La consulta sigue en
> T29 y el barrido en T30. El frontend sigue con mocks. No se inició T28. T28,
> si la compra de esa clave sigue en `PENDING`, responde 409
> `IDEMPOTENCY_IN_PROGRESS`, «Hay una compra en curso con esta clave.», sin
> segundo cobro, sin otra compra y sin volver a descontar, aunque el segundo
> intento traiga otro pasajero (RF-70, RF-52). Cuando el primero termina
> `CONFIRMED`, el reintento igual devuelve esa compra. Si dos solicitudes con
> la misma clave pasan la búsqueda y la segunda choca al insertar con la
> restricción única `(channel, idempotencyKey)`, la transacción se revierte y
> se resuelve como la búsqueda inicial: 409 `IDEMPOTENCY_IN_PROGRESS` mientras
> la ganadora sigue en cobro, una sola compra, un solo cobro y el disponible
> baja 1 (RF-31). Tras un 409 `INSUFFICIENT_CAPACITY` no queda fila, así que
> la misma clave se procesa como compra nueva y puede confirmarse cuando se
> libera el lugar (RF-53, RF-52). La consulta sigue en T29, el barrido en T30
> y las compras simultáneas en T31. El frontend sigue con mocks. No se inició
> T29. T29 expone `GET /purchases/:folio`. El folio se normaliza (recorte y
> mayúsculas) antes de buscar. Una compra `CONFIRMED` responde 200 con estado,
> viaje, contacto, correo enmascarado (`sebastian@gmail.com` →
> `s***@gmail.com`), total, canal e ítems; los boletos traen id, tipo y
> pasajero (RF-32, RF-62, RF-33). Una `REJECTED` responde 200 sin propiedad
> `tickets` y con el correo `l***@example.com`. Minúsculas y espacios
> exteriores devuelven la misma compra, con el folio en mayúsculas (RF-60).
> `ZZZZZZZZ`, `no-es-un-folio` y una compra que sigue `PENDING` responden 404
> `PURCHASE_NOT_FOUND`, «No se encontró la compra.», sin `stack`; la fila
> `PENDING` permanece (RF-34). El barrido sigue en T30. El frontend sigue con
> mocks. No se inició T30. T30, al iniciar la aplicación, borra las compras
> `PENDING` más antiguas que `PAYMENT_TIMEOUT_MS` + 30 s y devuelve sus
> lugares (RF-57, RF-58). Con el tiempo límite en 60000 ms, una `PENDING` de
> 2 generales y 1 preferente (disponible 6 y 3) más vieja que ese margen
> desaparece: el disponible vuelve a 8 y 4, y no quedan partidas ni boletos.
> Una `CONFIRMED` igual de antigua permanece, con folio `HGFEDCBA` y el
> disponible en 7. Una `PENDING` de un general dentro del margen (tiempo
> límite + 15 s) sigue `PENDING`, con folio `ABCDEFGH`, su partida y el
> disponible en 4. El frontend sigue con mocks. No se inició T31. T31
> lanza 30 compras simultáneas, repartidas entre `POST /web/purchases` y
> `POST /pos/purchases`, contra `tickets_test`. Con un general de capacidad
> 5, el cobro se retiene hasta ver 5 compras `PENDING`, `available` 0 y
> cero boletos; al aprobar quedan exactamente 5 confirmadas, 5 boletos y
> `available` 0, y las otras 25 responden 409 `INSUFFICIENT_CAPACITY`,
> «No hay cupo suficiente.», sin `stack` (RNF-1, RF-27). La variante mixta
> (capacidades 5 y 3, orden de tipos alternado) termina sin interbloqueo:
> 3 confirmadas con dos boletos, el resto 409, general en 2 y preferente
> en 0 (RF-27). Treinta `POST /web/purchases` con la misma clave
> `same-key-01` registran una sola compra: una 201 `CONFIRMED` y 29
> respuestas 409 `IDEMPOTENCY_IN_PROGRESS`, con un solo cobro (RF-31).
> Con capacidad 30, 15 cobros `DECLINED` por la web y 15 `APPROVED` por el
> punto de venta, las 30 quedan `PENDING` con disponible 0 y, al soltar el
> cobro, 15 quedan `CONFIRMED` con un boleto y 15 `REJECTED` con cero;
> `available` más los boletos confirmados iguala la capacidad (RNF-2).
> El rojo se demostró quitando `available >= n`: las que no cabían
> respondieron 500 en lugar de 409, y se restauró la condición. El
> frontend sigue con mocks. No se inició T32. T32 sustituye los mocks por
> `fetch` a `/api` y reenvía solo las rutas públicas con `BACKEND_URL`.
> La compra envía `Idempotency-Key` (RF-28) y `payment.token` (RF-36). El
> intento abierto conserva la clave, para que un reenvío coincida con
> RF-29, y la sustituye cuando la compra termina en `CONFIRMED` o
> `REJECTED`; el reintento tras rechazo usa otra clave (RF-69). La
> conservación de la clave no tiene prueba unitaria propia: la de RF-29
> sigue siendo la integración de T27. Los errores HTTP se traducen con
> `lib/texts.ts`. La búsqueda en `npm run dev` mostró los viajes del seed.
> T33 cubre la página de búsqueda con React Testing Library y `lib/api`
> simulado (RF-68, RF-50 y la búsqueda de RF-40). El `min` es el día local;
> una fecha anterior queda inválida, muestra «No puedes elegir una fecha
> anterior a hoy.» y deshabilita «Buscar». Sin origen, el destino sigue
> deshabilitado con «Elige primero un origen»; Mérida ofrece Campeche y
> Cancún, y Cancún solo Mérida. Mientras `searchTrips` no resuelve, el botón
> dice «Buscando viajes…», queda deshabilitado y un segundo clic no lanza
> otra búsqueda. El rojo (DEC-023) vació `min`, fijó los destinos sin mirar
> el origen y quitó `!searching`: las tres fallaron por esa aserción y se
> restauró `app/page.tsx`. La pantalla quedó igual. T34 cubre la página de
> compra con React Testing Library y `lib/api` simulado (RF-39, RF-61 y la
> compra de RF-40). Pedir 11 generales con máximo 10 deja la cantidad en 10,
> deshabilita «+» y muestra el aviso del máximo; 8 generales y 5 preferentes
> quedan en 8 y 2. El desglose, antes de enviar, muestra 2 generales y 1
> preferente en $2,250.00 y, al dejar 1 general, $650.00. Mientras
> `createWebPurchase` no resuelve, «Enviar compra» pasa a «Enviando la
> compra…», queda deshabilitado y un segundo clic no lanza otra compra. El
> rojo (DEC-023) quitó el tope de cantidad, el aviso, el desglose calculado
> y el bloqueo del envío: las tres fallaron por esa aserción y se restauró
> la página. La pantalla quedó igual. T35 cubre la pantalla de rechazo y los
> mensajes de error de la compra con React Testing Library y `lib/api`
> simulado (RF-42, RF-55 y RF-69). Si la compra falla sin registrarse, el
> aviso muestra «No hay cupo suficiente.», después «El viaje ya salió.» y
> después «Los datos son inválidos.», sin folio y sin la pantalla de
> rechazo. Un pago `REJECTED` muestra como encabezado «El pago fue
> rechazado», luego «No se realizó ningún cobro y no se emitieron boletos.»
> y, en un párrafo posterior, «Folio de referencia para soporte: ECFE59NB»;
> no lista boletos ni abre el folio. «Intentar de nuevo» conserva 1 general,
> pasajero y contacto «Luis Pérez», luis@example.com y total $650.00, y no
> envía otra compra. El rojo (DEC-023) mostró el código en lugar del mensaje,
> puso el folio como encabezado, quitó el aviso de que no hubo cobro, listó
> boletos y vació el formulario al reintentar: las tres fallaron por esa
> aserción y se restauró la página. La pantalla quedó igual. T36 no cubre
> ningún RF (enunciado §4 y constitución, punto 1). Verificación por comando
> y manual: `docker compose up --build` deja `db`, el backend solo en
> `127.0.0.1:3001` y el frontend en `:3000`. La primera ejecución salió con
> código 1 porque `next build` typecheckeaba las pruebas. Tras excluir
> `test` del `tsconfig` de la app, la segunda ejecución construyó ambas
> imágenes y sigue en primer plano. El volumen ya tenía el seed, así que no
> volvió a cargarlo ni se aplicaron migraciones pendientes. En
> `http://localhost:3000`, Mérida → Cancún el 2026-12-10 mostró los viajes
> del seed, incluido el de las 16:00 agotado. No se borró el volumen para
> simular un clon vacío. No se inició T37. T37 cubre el flujo del cajero
> con la colección `docs/postman/cashier.postman_collection.json` (RF-17 y
> RF-67, H3). Verificación manual, sin prueba nueva con nombre de RF: el
> plan ya asigna esos RF a integración. Antes no existía `docs/postman/`.
> La primera ejecución con Newman salió con código 1 (`Intl is not defined`
> en la búsqueda; 14 aserciones fallidas). Tras calcular la fecha como el
> día siguiente en UTC−6, las cinco peticiones en orden contra
> `127.0.0.1:3001` salieron con código 0: búsqueda Mérida → Cancún el
> 2026-12-10 (viaje de las 08:30), detalle 200, `POST /pos/purchases` sin
> campo `channel` respondió 201 `CONFIRMED` `channel` `POS` folio
> `3DV7MX7Z` con clave `mbTXe8RMn5JM570m`, el reintento devolvió ese folio
> y `GET /purchases/3DV7MX7Z` respondió 200. No se repitió Newman. No se
> inició T38. T38 no cubre ningún RF (enunciado §4, README). Verificación
> manual: `README.md` resume modelo de datos, decisiones de arquitectura y
> diseño, supuestos, casos límite, riesgos técnicos y consideraciones
> postergadas, y enlaza `docs/engineering-decisions.md`. Esos resúmenes
> describen lo ya implementado y dejan la E2E como prevista en T39. Los
> comandos de ejecución y de pruebas coinciden con los verificados en
> `AGENTS.md`; `npm run test:e2e` sigue previsto. `npm test` salió con
> código 0 (backend 24 suites y 90/90; frontend 5 suites y 17/17). `npm run
> lint` y `npm run format:check` salieron con código 0. T39 cubre el flujo
> principal con una sola prueba Playwright,
> `RF-1/RF-12/RF-32/RF-37/RF-38/RF-41/RF-43: busca un viaje, compra, ve el folio y lo consulta`,
> en `tests/e2e/main-flow.spec.ts`, contra el stack de Compose (pago
> `approve`, Chromium). El flujo ya existía: antes de romper,
> `npm run test:e2e` salió con código 0 (1 passed, 4.9s). Se quitó el
> párrafo del folio en `src/frontend/app/purchases/[folio]/page.tsx` y se
> reconstruyó solo `frontend`: la prueba salió con código 1. Llegó a
> «Compra confirmada» con Mérida → Cancún (10 dic 2026, 08:30), contacto
> CONTACTO E2E y boleto «General · ANA E2E», y no encontró `Folio:`
> (timeout 5000ms). Se restauró el párrafo, se reconstruyó `frontend` y
> `npm run test:e2e` salió con código 0 (1 passed, 5.3s). `npm test` salió
> con código 0 (backend 24 suites y 90/90; frontend 5 suites y 17/17).
> `npm run lint` y `npm run format:check` salieron con código 0. No se
> inició otra tarea.

| RF | Prioridad | Tarea | Prueba / verificación | Tipo | Resultado | Fecha |
| -- | --------- | ----- | --------------------- | ---- | --------- | ----- |
| RF-1 | Obligatorio | T14, T39 | Integración: `RF-1: viaje cerca de medianoche cae en el día del origen` (Mérida → Cancún a las 23:30 `America/Merida`, que es 00:30 del día siguiente en `America/Cancun`: `GET /trips` con la fecha de Mérida devuelve ese viaje; con la fecha siguiente, `[]`). T15 añadió tipos, `soldOut` y `departureAt` con desfase al mismo resultado. E2E (T39): la prueba del flujo principal busca Mérida → Cancún en el día local siguiente y muestra «Resultados» con un viaje que no está agotado | Integración, E2E | Aprobada | 2026-12-09 |
| RF-2 | Obligatorio | T12, T14 | Unitaria e integración (T12): `RF-2: la validación global responde 400 VALIDATION_ERROR con mensaje en español` (campo vacío → `details: [{ field: "name", message: "no debe estar vacío" }]`, sin el texto en inglés del validador). Integración (T14): `RF-2: parámetro faltante o fecha inválida → 400` (sin origen, destino o fecha, o con alguno vacío → `no debe estar vacío`; `2026-02-31`, `2026-02-29`, `10/12/2026` y una fecha con hora → `debe ser una fecha válida`; `2028-02-29` responde 200) | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-3 | Obligatorio | T11, T14 | Integración (T11): `RF-3: el seed incluye un viaje que sale en dos horas y otro que ya salió` (Mérida → Campeche, a dos horas de la carga). Integración (T14): `RF-3: excluye el viaje ya salido` (el de hace dos horas no aparece al buscar su día local; el de dentro de dos horas sí) | Integración | Aprobada | 2026-12-09 |
| RF-4 | Obligatorio | T3, T15 | Manual (T3): cada resultado de Mérida → Cancún el 2026-12-10 muestra tipo, precio en MXN y lugares disponibles. Integración (T15): `RF-4: incluye tipos con precio y disponibles` (`GET /trips` devuelve General `priceCents` 65000 y `available` 12, y Preferente `priceCents` 90000 y `available` 4, con `id` de cada tipo) | Manual, Integración | Aprobada | 2026-12-09 |
| RF-5 | Obligatorio | T3, T11, T15 | Manual (T3): el viaje de las 16:00 aparece como «Agotado»; el de las 11:00, con lugares, no. Integración (T11): `RF-5: el viaje agotado sembrado incluye sus compras confirmadas`. Integración (T15): `RF-5: agotado solo si ningún tipo tiene lugares` (ambos tipos en 0 → `soldOut` true y el viaje sigue en la lista; con lugares en algún tipo → `soldOut` false) | Manual, Integración | Aprobada | 2026-12-09 |
| RF-6 | Obligatorio | T15, T16 | Integración (T15): `RF-6: hora con desfase del origen` (Mérida `America/Merida` a las 23:30 → `YYYY-MM-DDT23:30:00-06:00`; Cancún `America/Cancun` a las 09:15 → `YYYY-MM-DDT09:15:00-05:00`). Integración (T16): `RF-6: detalle con hora local y máximo` (`GET /trips/:tripId` devuelve origen, destino, `originTimezone` `America/Merida`, `departureAt` `T23:30:00-06:00`, General y Preferente con precio y disponibles, `soldOut` false y `maxTicketsPerPurchase` 10) | Integración | Aprobada | 2026-12-09 |
| RF-7 | Obligatorio | T16 | Integración: `RF-7: id inexistente o mal formado → 404` (`00000000-0000-4000-8000-000000000000` y `no-es-un-uuid` → 404 `TRIP_NOT_FOUND`, mensaje «No se encontró el viaje.», sin `stack`) | Integración | Aprobada | 2026-12-09 |
| RF-8 | Obligatorio | T8, T10, T11 | T8, comando: `TicketType` tiene `priceCents`, `capacity`, `available` y único (`tripId`, `name`). T10, integración: `RF-8: la base rechaza precio cero`, `RF-8: la base rechaza capacidad cero`. T11, integración: `RF-8: cada viaje sembrado tiene al menos un tipo` | Comando, Integración | Aprobada | 2026-12-09 |
| RF-9 | Obligatorio | T15 | Integración: `RF-9: viaje con generales agotados y preferentes libres no está agotado` (General `available` 0 y Preferente `available` 5 → `soldOut` false). La respuesta no incluye una capacidad sumada del viaje | Integración | Aprobada | 2026-12-09 |
| RF-10 | Obligatorio | T8, T11, T16 | T8, comando: `Trip.maxTicketsPerPurchase` es `integer NOT NULL DEFAULT 10`. T11, integración: `RF-10: máximo por defecto 10` (los 47 viajes sembrados valen 10). Integración (T16): el detalle de un viaje sin máximo explícito responde `maxTicketsPerPurchase` 10 | Comando, Integración | Aprobada | 2026-12-09 |
| RF-11 | Obligatorio | T22 | Integración: `RF-11/RF-12: compra mixta confirmada con un boleto por pasajero` (`POST /web/purchases` con 2 General a 65000 centavos y 1 Preferente a 95000 → 201 e ítems de ambos tipos). El tipo de otro viaje quedó en T23 | Integración | Aprobada | 2026-12-09 |
| RF-12 | Obligatorio | T22, T39 | Integración: `RF-11/RF-12: compra mixta confirmada con un boleto por pasajero` (201 `CONFIRMED` y tres boletos, uno por pasajero; durante el cobro la compra está `PENDING`, con dos ítems y cero boletos). El pago no aprobado sigue en T25. E2E (T39): la compra confirmada del flujo principal muestra el boleto «General · ANA E2E» | Integración, E2E | Aprobada | 2026-12-09 |
| RF-13 | Obligatorio | T8, T18, T26 | Comando (T8): `Purchase.folio` es `character(8)` con índice único. Unitaria (T18): `RF-13: longitud, alfabeto y sin ambiguos` (64 folios de 8 mayúsculas del alfabeto de 31, sin `0`, `O`, `1`, `I` ni `L`, y no todos iguales). Integración (T26): `RF-13: generador forzado a repetir un folio existente → la compra se registra con otro folio` (el generador devuelve primero `K7XM4QPA`, ya ocupado, y luego `ABCDEFGH`; `POST /web/purchases` responde 201 `CONFIRMED` con `ABCDEFGH`; la compra previa conserva `K7XM4QPA`; el cobro usa el folio nuevo y el disponible baja 1) | Comando, Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-14 | Obligatorio | T22 | Integración: la prueba `RF-11/RF-12: compra mixta confirmada con un boleto por pasajero` (cada boleto trae `id` uuid distinto, `ticketType` y `passengerName` normalizado; esos id son las filas de `Ticket`) | Integración | Aprobada | 2026-12-09 |
| RF-15 | Obligatorio | T18, T22 | Unitaria (T18): `RF-15: suma precio × cantidad por tipo` (2 × 65000 + 1 × 95000 = 225000 centavos). Integración (T22): `RF-15/RF-16: el proveedor falso recibe el total` (respuesta y cobro en 225000; el precio unitario sale del catálogo, no del cliente) | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-16 | Obligatorio | T22 | Integración: `RF-15/RF-16: el proveedor falso recibe el total` (una sola llamada con `amountCents` 225000, `currency` `MXN`, `reference` igual al folio, la clave de idempotencia y el token) | Integración | Aprobada | 2026-12-09 |
| RF-17 | Obligatorio | T8, T22, T37 | Comando (T8): enum `Channel` `{WEB,POS}` en `Purchase`. Integración (T22): `RF-17: canal según la ruta aunque el cuerpo diga otro` (`POST /web/purchases` con `channel` `POS` en el cuerpo responde y guarda `WEB`; `POST /pos/purchases` con `channel` `WEB` responde y guarda `POS`). Manual (T37): la colección del cajero hace `POST /pos/purchases` sin campo `channel` y responde 201 `CONFIRMED` con `channel` `POS` (folio `3DV7MX7Z`); `GET /purchases/3DV7MX7Z` también devuelve `POS` | Comando, Integración, Manual | Aprobada | 2026-12-09 |
| RF-18 | Obligatorio | T21 | Integración: `RF-18: contacto inválido → 400 en web y punto de venta` (`contact.email` `no-es-correo` → 400 `VALIDATION_ERROR`, `details: [{ field: "contact.email", message: "debe ser un correo válido" }]`, en `POST /web/purchases` y `POST /pos/purchases`) | Integración | Aprobada | 2026-12-09 |
| RF-19 | Obligatorio | T21 | Integración: `RF-19: pasajeros no coinciden con la cantidad → 400 en web y punto de venta` (cantidad 2 y un solo nombre → `items.0.passengerNames`, «debe incluir un nombre por boleto», en ambas rutas) | Integración | Aprobada | 2026-12-09 |
| RF-20 | Obligatorio | T21, T23 | Integración (T21): `RF-20: cantidad no entera → 400 en web y punto de venta` (`quantity` 1.5 → `items.0.quantity`, «debe ser un entero», en ambas rutas). Integración (T23): `RF-20: tipo de otro viaje → 400` (el General de otro viaje → 400 `VALIDATION_ERROR`, `items.0.ticketTypeId` «no pertenece al viaje», sin compra, sin cobro y sin descontar lugares) | Integración | Aprobada | 2026-12-09 |
| RF-21 | Obligatorio | T23 | Integración: `RF-21: exceso del máximo → 400` (viaje con `maxTicketsPerPurchase` 2 y capacidad 10; pedir 3 → 400 `VALIDATION_ERROR`, `items` «excede el máximo por compra», sin compra, sin cobro y sin descontar lugares) | Integración | Aprobada | 2026-12-09 |
| RF-22 | Obligatorio | T23 | Integración: `RF-22: viaje inexistente → 404` (`00000000-0000-4000-8000-000000000000` → 404 `TRIP_NOT_FOUND`, «No se encontró el viaje.», sin `stack`, sin compra y sin cobro) | Integración | Aprobada | 2026-12-09 |
| RF-23 | Obligatorio | T23 | Integración: `RF-23: viaje salido → 409 TRIP_DEPARTED sin registro` (salida hace 2 horas → 409 `TRIP_DEPARTED`, «El viaje ya salió.», cero compras de ese viaje, sin cobro y con `available` igual) | Integración | Aprobada | 2026-12-09 |
| RF-24 | Obligatorio | T24 | Integración: `RF-24: cupo insuficiente (también mixto) → 409 sin registro` (pedir 3 generales con `available` 2, y una mixta de 1 general con 5 disponibles más 2 preferentes con 1 disponible → 409 `INSUFFICIENT_CAPACITY`, «No hay cupo suficiente.», sin compra, sin `stack` y con el disponible igual en todos los tipos) | Integración | Aprobada | 2026-12-09 |
| RF-25 | Obligatorio | T24 | Integración: `RF-25: no se llama al proveedor` (pedir 3 generales con `available` 2 → 409 `INSUFFICIENT_CAPACITY` y el proveedor falso no recibe ningún cobro; tampoco queda compra ni cambia el disponible) | Integración | Aprobada | 2026-12-09 |
| RF-26 | Obligatorio | T25 | Integración: `RF-26/RF-54: rechazo → 201 REJECTED sin boletos` (`POST /web/purchases` con el proveedor en `DECLINED` → 201, `status` `REJECTED`, folio de 8 caracteres, correo `a***@gmail.com`, un General a 65000 centavos, sin `tickets`, sin `error` y sin `stack`; la fila queda `REJECTED` y con cero boletos) | Integración | Aprobada | 2026-12-09 |
| RF-27 | Obligatorio | T10, T31 | Integración (T10): `RF-27: la base rechaza available negativo`, `RF-27: la base rechaza available mayor que capacity`. Concurrencia (T31): `RNF-1/RF-27: exactamente 5 confirmadas, available = 0, 5 boletos, el resto 409` (30 compras de 1 general, 15 web y 15 POS, capacidad 5; con el cobro retenido hay 5 `PENDING`, `available` 0 y cero boletos; al aprobar, 5 responden 201 `CONFIRMED` con un boleto y 25 responden 409 `INSUFFICIENT_CAPACITY`, «No hay cupo suficiente.», sin `stack`) y `RF-27: compras mixtas sin interbloqueo ni sobreventa` (30 compras de 1 general y 1 preferente, orden de tipos alternado, capacidades 5 y 3; 3 responden 201 `CONFIRMED` con dos boletos y 27 responden 409; general queda en 2 y preferente en 0) | Integración, Concurrencia | Aprobada | 2026-12-09 |
| RF-28 | Obligatorio | T21, T32 | Integración (T21): `RF-28: sin clave de idempotencia → 400 en web y punto de venta` (sin encabezado → `Idempotency-Key`, «es obligatorio») y `RF-28: clave con formato inválido → 400 en web y punto de venta` (`abc` → «tiene un formato inválido»). Ambas rutas. Unitaria (T32): `RF-28: la compra envía Idempotency-Key` (`POST /api/web/purchases` con `Idempotency-Key` de 8 a 64 caracteres `[A-Za-z0-9_-]`). Manual (T32): la compra del navegador quedó confirmada; sin esa clave la API responde 400 | Integración, Unitaria, Manual | Aprobada | 2026-12-09 |
| RF-29 | Obligatorio | T27, T32 | Integración (T27): `RF-29: reintento igual devuelve la original sin cobrar ni descontar` (un segundo `POST /web/purchases` con la misma clave y los mismos datos responde 201 con el mismo cuerpo, folio incluido; el proveedor recibe un solo cobro y `available` baja 1. El reintento de una compra `REJECTED` devuelve esa compra, sin segundo cobro y sin volver a mover el disponible). T32 conserva en el cliente la clave del intento abierto, para que un reenvío use la misma, y la sustituye al terminar en `CONFIRMED` o `REJECTED`. No añade una prueba unitaria de esa conservación | Integración | Aprobada | 2026-12-09 |
| RF-30 | Obligatorio | T27 | Integración: `RF-30/RF-51: misma clave con otro pasajero o token → 409` (otro pasajero, o el mismo pasajero con otro token, responde 409 `IDEMPOTENCY_KEY_REUSED`, «La clave de idempotencia ya se usó con otros datos.», sin `stack`; no hay segundo cobro, el disponible solo baja por las compras confirmadas y sigue habiendo una sola compra, con el pasajero original) | Integración | Aprobada | 2026-12-09 |
| RF-31 | Obligatorio | T28, T31 | Integración: `RF-31: choque en la inserción no crea una segunda compra` (dos `POST /web/purchases` con la misma clave pasan la búsqueda y esperan el bloqueo de la fila del tipo; al soltarlo, una inserta `PENDING` y la otra choca con la restricción única, se revierte y responde 409 `IDEMPOTENCY_IN_PROGRESS` sin segundo cobro; queda una compra, el disponible baja 1 y, al aprobar, esa compra queda `CONFIRMED` con un boleto). Concurrencia (T31): `RF-31: misma clave simultánea → una sola compra` (30 `POST /web/purchases` a la vez con la clave `same-key-01` y capacidad 30; con el cobro retenido hay una `PENDING`, un solo cobro y `available` 29; al aprobar, una responde 201 `CONFIRMED` con un boleto y las otras 29 responden 409 `IDEMPOTENCY_IN_PROGRESS`, «Hay una compra en curso con esta clave.», sin `stack`; queda una sola compra) | Integración, Concurrencia | Aprobada | 2026-12-09 |
| RF-32 | Obligatorio | T6, T29, T39 | Manual (T6): K7XM4QPA muestra estado Confirmada, viaje Mérida → Cancún, contacto PASAJERO DE EJEMPLO, correo p***@example.com, total $1,300.00 y canal Web. Integración (T29): `RF-32/RF-62: datos con correo enmascarado` (`GET /purchases/:folio` de una compra `CONFIRMED` → 200 con estado, viaje Mérida → Cancún, contacto ANA LÓPEZ, correo `s***@gmail.com`, total 225000 centavos, canal `WEB` e ítems General y Preferente; el cuerpo no incluye `sebastian@gmail.com` ni `stack`; la fila guarda el correo completo). E2E (T39): consultar el folio de la compra recién hecha muestra otra vez ese folio, «Confirmada», Mérida → Cancún, CONTACTO E2E y «General · ANA E2E» | Manual, Integración, E2E | Aprobada | 2026-12-09 |
| RF-33 | Obligatorio | T6, T29 | Manual (T6): K7XM4QPA muestra «General · GENERAL 1» y «General · GENERAL 2» con identificador; B7NP4QRS no muestra boletos. Integración (T29): `RF-33: boletos solo en confirmada` (la confirmada responde 200 con tres boletos, id uuid, tipo y pasajero, que son las filas de `Ticket`; la `REJECTED` responde 200 sin propiedad `tickets`, con correo `l***@example.com` y cero boletos en la fila) | Manual, Integración | Aprobada | 2026-12-09 |
| RF-34 | Obligatorio | T6, T29 | Manual (T6): ZZZZZZZZ muestra «No se encontró la compra.» Integración (T29): `RF-34: folio inexistente → 404` (`ZZZZZZZZ`, `no-es-un-folio` y el folio de una compra que sigue `PENDING` → 404 `PURCHASE_NOT_FOUND`, «No se encontró la compra.», sin `stack`; la fila `PENDING` sigue en la base) | Manual, Integración | Aprobada | 2026-12-09 |
| RF-35 | Obligatorio | T12 | Unitaria e integración: `RF-35: un error inesperado responde 500 INTERNAL_ERROR sin trazas` (el cuerpo no incluye `SECRET_STACK_TOKEN` ni `stack`). Integración: `RF-35: una ruta inexistente responde con el cuerpo uniforme` (404 `NOT_FOUND`). Unitaria: `RF-35: un error de dominio responde con el cuerpo uniforme` (409 `INSUFFICIENT_CAPACITY`). Los 404 de viaje o folio y los 409 de una compra real quedan en esas tareas | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-36 | Obligatorio | T21, T22, T32 | Integración (T21): `RF-36: sin token de pago → 400 en web y punto de venta` (`payment` sin `token` → `payment.token`, «es obligatorio», en ambas rutas). La huella del token está en T20. T22 persiste `requestHash` al confirmar; la prueba de RF-11/RF-12 comprueba que coincide y que la fila no contiene el token. Unitaria (T32): `RF-36: envía el token de pago` (el cuerpo de `POST /api/web/purchases` lleva `payment.token` `tok_simulated`) | Integración, Unitaria | Aprobada | 2026-12-09 |
| RF-37 | Obligatorio | T3, T7, T39 | Manual (T3): la búsqueda exige origen, destino y fecha; el botón permanece deshabilitado si falta alguno. Manual (T7): en el recorrido, sin origen el destino sigue deshabilitado y sin fecha el botón «Buscar» también. E2E (T39): origen Mérida, destino Cancún y la fecha del día siguiente muestran «Resultados» | Manual, E2E | Aprobada | 2026-12-09 |
| RF-38 | Obligatorio | T4, T7, T39 | Manual (T4): desde un resultado se abre la compra; se capturan cantidades, contacto y un nombre por pasajero, y se envía. Manual (T7): 2 generales y 1 preferente, con pasajeros y contacto, envían y abren el folio. E2E (T39): desde el primer resultado que no está agotado se pide 1 general, pasajero «Ana E2e» y contacto «Contacto E2e», y se envía la compra | Manual, E2E | Aprobada | 2026-12-09 |
| RF-39 | Obligatorio | T4, T7, T34 | Manual (T4 y T7): pedir 11 generales en el viaje de las 08:30 deja la cantidad en 10, deshabilita «+» y avisa que no se puede superar el máximo de la compra. Unitaria (T34): `RF-39: no permite superar el máximo` (pedir 11 generales con máximo 10 deja la cantidad en 10, deshabilita ambos «+» y muestra «No puedes sumar más boletos que el máximo de esta compra.»; con 8 generales, pedir 5 preferentes deja 2; al bajar a 7 el aviso desaparece y un «+» de preferente en el tope no sube de 2) | Manual, Unitaria | Aprobada | 2026-12-09 |
| RF-40 | Obligatorio | T3, T4, T6, T7, T33, T34 | Manual (búsqueda, T3 y T7): «Buscando viajes…» y botón deshabilitado mientras carga. Manual (compra, T4 y T7): «Enviando la compra…» y formulario deshabilitado mientras carga. Manual (consulta, T6 y T7): «Consultando la compra…» con campo y botón deshabilitados. El «Cargando la compra…» del detalle lo vio T6; T7 no lo alcanzó a observar. Unitaria (T33, búsqueda): `RF-40: botón deshabilitado durante la búsqueda` (con `searchTrips` sin resolver, el botón pasa a «Buscando viajes…» y queda deshabilitado; un segundo clic no vuelve a llamar; al resolver, «Buscar» se habilita). Unitaria (T34, compra): `RF-40: no permite reenviar mientras carga` (con `createWebPurchase` sin resolver, el botón pasa a «Enviando la compra…» y queda deshabilitado, igual que la cantidad; un segundo clic no vuelve a llamar; al resolver, abre `/purchases/DPUXKGA7`). La consulta sigue en verificación manual | Manual, Unitaria | Aprobada | 2026-12-09 |
| RF-41 | Obligatorio | T5, T7, T39 | Manual (T5): `/purchases/AHN6PKEY` con folio y boleto. Manual (T7): `/purchases/SDWDU8R5` con folio y tres boletos. E2E (T39): la compra confirmada muestra `Folio:` de 8 caracteres y el boleto «General · ANA E2E». Al quitar ese párrafo, la misma prueba no encontró `Folio:` y salió con código 1; restaurado el párrafo, salió con código 0 | Manual, E2E | Aprobada | 2026-12-09 |
| RF-42 | Obligatorio | T2, T5, T7, T35 | T2: `RF-42: muestra cupo insuficiente en español`; `RF-42: muestra viaje ya salido en español`; `RF-42: muestra datos inválidos en español`. T5 y T7 manual: la compra muestra «No hay cupo suficiente.», «El viaje ya salió.» y «Los datos son inválidos.» sin folio. Unitaria (T35): `RF-42: mensaje en español por código (INSUFFICIENT_CAPACITY, TRIP_DEPARTED, VALIDATION_ERROR)` (si la compra falla sin registrarse, el aviso muestra «No hay cupo suficiente.», luego «El viaje ya salió.» y luego «Los datos son inválidos.»; no aparece folio ni «El pago fue rechazado», y no navega) | Unitaria, Manual | Aprobada | 2026-12-09 |
| RF-43 | Obligatorio | T6, T7, T39 | Manual (T6): `/purchases` abre K7XM4QPA. Manual (T7): el mismo formulario abre SDWDU8R5, K7XM4QPA, B7NP4QRS y ZZZZZZZZ. E2E (T39): desde «Consultar otro folio» se escribe el folio recién emitido y la consulta vuelve a mostrar ese mismo folio | Manual, E2E | Aprobada | 2026-12-09 |
| RF-44 | Obligatorio | T17 | Unitaria: `RF-44: rechaza en modo decline` (`PAYMENT_SIMULATION_MODE=decline` → `DECLINED`) | Unitaria | Aprobada | 2026-12-09 |
| RF-45 | Obligatorio | T17 | Unitaria: `RF-45: aprueba por defecto` (sin la variable y con `approve` → `APPROVED`) | Unitaria | Aprobada | 2026-12-09 |
| RF-46 | Obligatorio | T20, T22 | Unitaria (T20): `RF-46: la huella no contiene el token en claro` (el SHA-256 hex de 64 caracteres de la solicitud con token `tok_live_Secret-Payment-Token` no incluye ese token; el JSON canónico solo lleva el SHA-256 del token). T22 guarda esa huella en `requestHash`; la prueba de RF-11/RF-12 comprueba que la fila confirmada coincide y no contiene el token | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-47 | Obligatorio | T13 | Integración: `RF-47: solo orígenes con viajes futuros, incluidos agotados` (`GET /origins` devuelve Mérida `America/Merida`, cuyo único viaje futuro está agotado, y Cancún `America/Cancun`, con cupo; no devuelve Campeche, que solo tiene viajes ya salidos, ni Progreso, que no tiene viajes) | Integración | Aprobada | 2026-12-09 |
| RF-48 | Obligatorio | T13 | Integración: `RF-48: destinos del origen` (Mérida → Campeche por el viaje futuro agotado, sin Cancún porque ese viaje ya salió; Cancún → Mérida; Campeche → lista vacía). `origen inexistente → lista vacía` (Marte → 200 `[]`). `falta origin → 400` (sin parámetro y `origin` vacío → 400 `VALIDATION_ERROR`, `details: [{ field: "origin", message: "no debe estar vacío" }]`). La búsqueda vacía de RF-49 quedó cubierta en T14 | Integración | Aprobada | 2026-12-09 |
| RF-49 | Obligatorio | T3, T14 | Manual (T3): Mérida → Cancún el 2026-12-09 muestra «No hay viajes para ese origen, destino y fecha.» Integración (T14): `RF-49: sin coincidencias o lugar inexistente → lista vacía` (día sin viajes, origen «Marte», destino «Marte» y fecha de hace tres días → 200 `[]`) | Manual, Integración | Aprobada | 2026-12-09 |
| RF-50 | Obligatorio | T3, T7, T33 | Manual (T3 y T7): el origen se elige de una lista; Mérida solo ofrece Campeche y Cancún. Unitaria (T33): `RF-50: destinos según el origen` (sin origen el destino está deshabilitado y solo dice «Elige primero un origen»; Mérida ofrece Campeche y Cancún; Cancún ofrece solo Mérida) | Manual, Unitaria | Aprobada | 2026-12-09 |
| RF-51 | Obligatorio | T20, T27 | Unitaria (T20): `RF-51: el orden de los tipos y los tipos en cero no cambian la huella` (reordenar tipos, un tipo en 0 con pasajero, y espacios, mayúsculas o NFC dan el mismo SHA-256), `RF-51: otro pasajero, cantidad o token sí la cambian` (otro nombre, el orden de los pasajeros, la cantidad, el token, el viaje, el nombre de contacto y el correo cambian la huella). Integración (T27): `RF-30/RF-51: misma clave con otro pasajero o token → 409` (la misma clave con otro pasajero o con otro token responde 409 `IDEMPOTENCY_KEY_REUSED` y no registra otra compra) | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-52 | Obligatorio | T28 | Integración: `RF-70: clave en cobro → 409 sin otro cobro` (mientras la compra está `PENDING`, la misma clave, con los mismos datos o con otro pasajero, responde 409 `IDEMPOTENCY_IN_PROGRESS` y no inicia otra compra) y `RF-53: tras 409 por cupo, la misma clave se procesa como nueva` (ese 409 no liga la clave: al liberarse el lugar, la misma clave registra una compra nueva) | Integración | Aprobada | 2026-12-09 |
| RF-53 | Obligatorio | T28 | Integración: `RF-53: tras 409 por cupo, la misma clave se procesa como nueva` (capacidad 1; mientras otra compra ocupa el lugar, la clave recibe 409 `INSUFFICIENT_CAPACITY` sin fila ni cobro; al rechazarse ese pago el lugar vuelve a 1 y la misma clave responde 201 `CONFIRMED` con otro folio, un boleto y un solo cobro; el disponible queda en 0) | Integración | Aprobada | 2026-12-09 |
| RF-54 | Obligatorio | T25 | Integración: `RF-26/RF-54: rechazo → 201 REJECTED sin boletos` (201 con folio y `status` `REJECTED`; el cuerpo es la compra, no `{ error }` de RF-35, y no incluye `tickets`) | Integración | Aprobada | 2026-12-09 |
| RF-55 | Obligatorio | T5, T7, T35 | Manual (T5): rechazo con folio ECFE59NB, sin boletos. Manual (T7): «El pago fue rechazado», «No se realizó ningún cobro y no se emitieron boletos.» y folio CZ2VSVVA en segundo plano, sin boletos. Unitaria (T35): `RF-55: rechazo como mensaje principal y folio secundario` (el encabezado del aviso es «El pago fue rechazado», sigue «No se realizó ningún cobro y no se emitieron boletos.» y después, en un párrafo, «Folio de referencia para soporte: ECFE59NB»; no muestra «General · LUIS PÉREZ» ni abre el folio) | Manual, Unitaria | Aprobada | 2026-12-09 |
| RF-56 | Obligatorio | T24 | Integración: `RF-56: con una compra en cobro (proveedor lento) otra compra no ve sus lugares` (capacidad 1; mientras `POST /web/purchases` espera al proveedor la compra está `PENDING`, sin boletos y `available` es 0; `POST /pos/purchases` por ese lugar → 409 `INSUFFICIENT_CAPACITY`, sin registro, sin segundo cobro y con el disponible en 0; al aprobar, la primera queda `CONFIRMED` con un boleto) | Integración | Aprobada | 2026-12-09 |
| RF-57 | Obligatorio | T25, T30 | Integración (T25): `RF-57: lugares devueltos` (2 generales y 1 preferente; durante el cobro el disponible baja de 8 y 4 a 6 y 3; al `DECLINED`, `POST /web/purchases` responde 201 `REJECTED` sin boletos y el disponible vuelve a 8 y 4). Integración (T30): `RF-58: una PENDING antigua se barre y devuelve sus lugares` (con `PAYMENT_TIMEOUT_MS` 60000, la `PENDING` antigua de 2 generales y 1 preferente devuelve el disponible de 6 y 3 a 8 y 4 al arrancar; no quedan lugares retenidos ni partidas ni boletos) | Integración | Aprobada | 2026-12-09 |
| RF-58 | Obligatorio | T25, T30 | Integración (T25): `RF-58: proveedor que falla o no responde → REJECTED y lugares devueltos` (excepción del proveedor: 2 generales, 201 `REJECTED`, `available` sigue en 6 y cero boletos; proveedor que no resuelve con `PAYMENT_TIMEOUT_MS` 50: 201 `REJECTED` en menos de 10 s, el lugar vuelve a 5 y un `APPROVED` tardío no cambia el estado ni crea boletos). Integración (T30): `RF-58: una PENDING antigua se barre y devuelve sus lugares` (con `PAYMENT_TIMEOUT_MS` 60000, la `PENDING` más vieja que el tiempo límite + 30 s se borra al arrancar y el disponible de 6 y 3 vuelve a 8 y 4; una `CONFIRMED` igual de antigua permanece) y `una PENDING reciente no se toca` (la `PENDING` dentro del margen, tiempo límite + 15 s, sigue `PENDING` con su partida y el disponible en 4) | Integración | Aprobada | 2026-12-09 |
| RF-59 | Obligatorio | T17 | Unitaria: `RF-59: lanza error en modo fail` (`PAYMENT_SIMULATION_MODE=fail` rechaza la promesa de `charge`) | Unitaria | Aprobada | 2026-12-09 |
| RF-60 | Obligatorio | T18, T29 | Unitaria (T18): `RF-60: recorta y pasa a mayúsculas` (`  k7xm4qpa  ` → `K7XM4QPA`). Integración (T29): `RF-60: folio con minúsculas y espacios` (`GET /purchases/` con el folio en minúsculas y espacios exteriores responde 200 con ese folio en mayúsculas, el mismo cuerpo de la compra y el correo `s***@gmail.com`) | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-61 | Obligatorio | T4, T7, T34 | Manual (T4 y T7): el desglose y el total se actualizan antes de enviar (2 generales y 1 preferente = $2,250.00; 1 general = $650.00). Unitaria (T34): `RF-61: desglose y total` (sin boletos el total es $0.00 y no hay líneas; 2 generales y 1 preferente muestran «General: $650.00 × 2 = $1,300.00», «Preferente: $950.00 × 1 = $950.00» y «Total: $2,250.00» antes de enviar; al dejar 1 general queda «General: $650.00 × 1 = $650.00» y «Total: $650.00») | Manual, Unitaria | Aprobada | 2026-12-09 |
| RF-62 | Obligatorio | T18, T29 | Unitaria (T18): `RF-62: s***@gmail.com` (`sebastian@gmail.com` → `s***@gmail.com`; primer carácter local, `***` y dominio completo). Integración (T29): `RF-32/RF-62: datos con correo enmascarado` (la consulta devuelve `s***@gmail.com` y no el correo guardado `sebastian@gmail.com`; la rechazada devuelve `l***@example.com`) | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-63 | Obligatorio | T21 | Integración: `RF-63: total de boletos en cero → 400 en web y punto de venta` (cantidad 0 y sin pasajeros → `items`, «debe solicitar al menos un boleto», en ambas rutas) | Integración | Aprobada | 2026-12-09 |
| RF-64 | Obligatorio | T21 | Integración: `RF-64: tipo de boleto repetido → 400 en web y punto de venta` (el mismo `ticketTypeId` dos veces → `items`, «no debe repetir un tipo de boleto», en ambas rutas) | Integración | Aprobada | 2026-12-09 |
| RF-65 | Obligatorio | T19, T21 | Unitaria (T19): `RF-65: " ana   lópez " → "ANA LÓPEZ"` (recorte, espacios internos a uno y mayúsculas con acento), `RF-65: formas Unicode equivalentes quedan iguales` (NFC y NFD de lópez → `LÓPEZ`), `RF-65: solo espacios → vacío` (nombre y correo), `RF-65: correo en minúsculas` (`  Ana@Example.COM  ` → `ana@example.com`). Integración (T21): `RF-65: solo espacios cuenta como vacío → 400 en web y punto de venta` (nombre y correo `   ` quedan vacíos; ambas rutas responden 400 `VALIDATION_ERROR` con `contact.name` y `contact.email`, «no debe estar vacío») | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-66 | Obligatorio | T21 | Integración: `RF-66: nombre que excede 100 caracteres → 400 en web y punto de venta` (101 caracteres → `contact.name`, «no debe exceder 100 caracteres», en ambas rutas) | Integración | Aprobada | 2026-12-09 |
| RF-67 | Obligatorio | T8, T27, T37 | Comando (T8): índice único (`channel`, `idempotencyKey`). Integración (T27): `RF-67: misma clave en web y POS → dos compras` (`POST /web/purchases` y `POST /pos/purchases` con la misma clave responden 201 `CONFIRMED` con folios distintos y su propio canal; el reintento de cada ruta devuelve la compra de ese canal; hay dos cobros y el disponible baja 2). Manual (T37): la compra POS genera `Idempotency-Key` por petición (`mbTXe8RMn5JM570m`) y el reintento con esa misma clave responde 201 con el mismo folio `3DV7MX7Z` | Comando, Integración, Manual | Aprobada | 2026-12-09 |
| RF-68 | Obligatorio | T3, T7, T33 | Manual (T3 y T7): `min` del día actual (2026-12-09); la fecha 2026-12-08 deja el campo inválido, el botón deshabilitado y «No puedes elegir una fecha anterior a hoy.» Unitaria (T33): `RF-68: fecha mínima hoy` (`min` es el día local; la fecha anterior queda `aria-invalid`, muestra «No puedes elegir una fecha anterior a hoy.» y deshabilita «Buscar»; la de hoy lo habilita) | Manual, Unitaria | Aprobada | 2026-12-09 |
| RF-69 | Obligatorio | T5, T7, T32, T35 | Manual (T5 y T7): «Intentar de nuevo» conserva 1 general, pasajero y contacto «Luis Pérez», luis@example.com y total $650.00. Unitaria (T32): `RF-69: el reintento tras rechazo usa una clave nueva` (tras una respuesta `REJECTED`, el siguiente `POST /api/web/purchases` envía otra `Idempotency-Key`). Unitaria (T35): `RF-69: reintentar conserva los datos` («Intentar de nuevo» deja 1 general, pasajero y contacto «Luis Pérez», luis@example.com y total $650.00; desaparecen el rechazo y el folio, y no envía otra compra) | Manual, Unitaria | Aprobada | 2026-12-09 |
| RF-70 | Obligatorio | T28 | Integración: `RF-70: clave en cobro → 409 sin otro cobro` (`POST /web/purchases` con el proveedor retenido deja la compra `PENDING`; un segundo POST con la misma clave y los mismos datos, y otro con otro pasajero, responden 409 `IDEMPOTENCY_IN_PROGRESS`, «Hay una compra en curso con esta clave.», sin `stack`, sin segundo cobro y sin segunda compra; el disponible baja 1. Al terminar el primero en `CONFIRMED`, el reintento igual responde 201 con el mismo cuerpo y sigue habiendo un solo cobro) | Integración | Aprobada | 2026-12-09 |
| RNF-1 | Obligatorio | T10, T31 | Integración (T10): los `CHECK` `available >= 0` y `available <= capacity` rechazan filas inválidas (las dos pruebas de RF-27). Concurrencia (T31): `RNF-1/RF-27: exactamente 5 confirmadas, available = 0, 5 boletos, el resto 409` y `RF-27: compras mixtas sin interbloqueo ni sobreventa` (30 compras simultáneas por ambos canales no venden más lugares que la capacidad: 5 generales confirmados con `available` 0; en la mixta, 3 generales y 3 preferentes, con disponible 2 y 0) | Integración, Concurrencia | Aprobada | 2026-12-09 |
| RNF-2 | Obligatorio | T22, T31 | Integración (T22): `RNF-2: available descontado igual a boletos emitidos` (General baja 2 y Preferente baja 1, igual a los boletos de esa compra; `available` más los boletos confirmados del tipo iguala `capacity`). Concurrencia (T31): `RNF-2: invariante del contador` (capacidad 30 y 30 compras simultáneas, 15 web con cobro `DECLINED` y 15 POS con `APPROVED`; mientras todas están `PENDING` el disponible es 0 y no hay boletos; al soltar el cobro quedan 15 `CONFIRMED` con un boleto y 15 `REJECTED` con cero, `available` 15, y `available` más los boletos confirmados iguala la capacidad) | Integración, Concurrencia | Aprobada | 2026-12-09 |
| RNF-3 | Obligatorio | T2 | `RNF-3: la navegación está en español`; `RNF-3: un código desconocido se explica en español` | Unitaria | Aprobada | 2026-12-09 |
| RNF-4 | Obligatorio | — | — | — | Sin cobertura | — |
