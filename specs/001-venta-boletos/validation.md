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
> No se inició T21.

| RF | Prioridad | Tarea | Prueba / verificación | Tipo | Resultado | Fecha |
| -- | --------- | ----- | --------------------- | ---- | --------- | ----- |
| RF-1 | Obligatorio | T14 | Integración: `RF-1: viaje cerca de medianoche cae en el día del origen` (Mérida → Cancún a las 23:30 `America/Merida`, que es 00:30 del día siguiente en `America/Cancun`: `GET /trips` con la fecha de Mérida devuelve ese viaje; con la fecha siguiente, `[]`). T15 añadió tipos, `soldOut` y `departureAt` con desfase al mismo resultado | Integración | Aprobada | 2026-12-09 |
| RF-2 | Obligatorio | T12, T14 | Unitaria e integración (T12): `RF-2: la validación global responde 400 VALIDATION_ERROR con mensaje en español` (campo vacío → `details: [{ field: "name", message: "no debe estar vacío" }]`, sin el texto en inglés del validador). Integración (T14): `RF-2: parámetro faltante o fecha inválida → 400` (sin origen, destino o fecha, o con alguno vacío → `no debe estar vacío`; `2026-02-31`, `2026-02-29`, `10/12/2026` y una fecha con hora → `debe ser una fecha válida`; `2028-02-29` responde 200) | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-3 | Obligatorio | T11, T14 | Integración (T11): `RF-3: el seed incluye un viaje que sale en dos horas y otro que ya salió` (Mérida → Campeche, a dos horas de la carga). Integración (T14): `RF-3: excluye el viaje ya salido` (el de hace dos horas no aparece al buscar su día local; el de dentro de dos horas sí) | Integración | Aprobada | 2026-12-09 |
| RF-4 | Obligatorio | T3, T15 | Manual (T3): cada resultado de Mérida → Cancún el 2026-12-10 muestra tipo, precio en MXN y lugares disponibles. Integración (T15): `RF-4: incluye tipos con precio y disponibles` (`GET /trips` devuelve General `priceCents` 65000 y `available` 12, y Preferente `priceCents` 90000 y `available` 4, con `id` de cada tipo) | Manual, Integración | Aprobada | 2026-12-09 |
| RF-5 | Obligatorio | T3, T11, T15 | Manual (T3): el viaje de las 16:00 aparece como «Agotado»; el de las 11:00, con lugares, no. Integración (T11): `RF-5: el viaje agotado sembrado incluye sus compras confirmadas`. Integración (T15): `RF-5: agotado solo si ningún tipo tiene lugares` (ambos tipos en 0 → `soldOut` true y el viaje sigue en la lista; con lugares en algún tipo → `soldOut` false) | Manual, Integración | Aprobada | 2026-12-09 |
| RF-6 | Obligatorio | T15, T16 | Integración (T15): `RF-6: hora con desfase del origen` (Mérida `America/Merida` a las 23:30 → `YYYY-MM-DDT23:30:00-06:00`; Cancún `America/Cancun` a las 09:15 → `YYYY-MM-DDT09:15:00-05:00`). Integración (T16): `RF-6: detalle con hora local y máximo` (`GET /trips/:tripId` devuelve origen, destino, `originTimezone` `America/Merida`, `departureAt` `T23:30:00-06:00`, General y Preferente con precio y disponibles, `soldOut` false y `maxTicketsPerPurchase` 10) | Integración | Aprobada | 2026-12-09 |
| RF-7 | Obligatorio | T16 | Integración: `RF-7: id inexistente o mal formado → 404` (`00000000-0000-4000-8000-000000000000` y `no-es-un-uuid` → 404 `TRIP_NOT_FOUND`, mensaje «No se encontró el viaje.», sin `stack`) | Integración | Aprobada | 2026-12-09 |
| RF-8 | Obligatorio | T8, T10, T11 | T8, comando: `TicketType` tiene `priceCents`, `capacity`, `available` y único (`tripId`, `name`). T10, integración: `RF-8: la base rechaza precio cero`, `RF-8: la base rechaza capacidad cero`. T11, integración: `RF-8: cada viaje sembrado tiene al menos un tipo` | Comando, Integración | Aprobada | 2026-12-09 |
| RF-9 | Obligatorio | T15 | Integración: `RF-9: viaje con generales agotados y preferentes libres no está agotado` (General `available` 0 y Preferente `available` 5 → `soldOut` false). La respuesta no incluye una capacidad sumada del viaje | Integración | Aprobada | 2026-12-09 |
| RF-10 | Obligatorio | T8, T11, T16 | T8, comando: `Trip.maxTicketsPerPurchase` es `integer NOT NULL DEFAULT 10`. T11, integración: `RF-10: máximo por defecto 10` (los 47 viajes sembrados valen 10). Integración (T16): el detalle de un viaje sin máximo explícito responde `maxTicketsPerPurchase` 10 | Comando, Integración | Aprobada | 2026-12-09 |
| RF-11 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-12 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-13 | Obligatorio | T8, T18 | Comando (T8): `Purchase.folio` es `character(8)` con índice único. Unitaria (T18): `RF-13: longitud, alfabeto y sin ambiguos` (64 folios de 8 mayúsculas del alfabeto de 31, sin `0`, `O`, `1`, `I` ni `L`, y no todos iguales). Reintento si choca: T26 | Comando, Unitaria | Aprobada | 2026-12-09 |
| RF-14 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-15 | Obligatorio | T18 | Unitaria: `RF-15: suma precio × cantidad por tipo` (2 × 65000 + 1 × 95000 = 225000 centavos). La compra mixta que cobra ese total sigue en T22 | Unitaria | Aprobada | 2026-12-09 |
| RF-16 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-17 | Obligatorio | T8 | Comando: enum `Channel` `{WEB,POS}` en `Purchase`. Que la ruta fije el canal: T22 | Comando | Aprobada | 2026-12-09 |
| RF-18 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-19 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-20 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-21 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-22 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-23 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-24 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-25 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-26 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-27 | Obligatorio | T10 | Integración: `RF-27: la base rechaza available negativo`, `RF-27: la base rechaza available mayor que capacity`. Compras simultáneas por ambos canales: T31 | Integración | Aprobada | 2026-12-09 |
| RF-28 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-29 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-30 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-31 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-32 | Obligatorio | T6 | Manual: K7XM4QPA muestra estado Confirmada, viaje Mérida → Cancún, contacto PASAJERO DE EJEMPLO, correo p***@example.com, total $1,300.00 y canal Web. Integración: T29 | Manual | Aprobada | 2026-12-09 |
| RF-33 | Obligatorio | T6 | Manual: K7XM4QPA muestra «General · GENERAL 1» y «General · GENERAL 2» con identificador; B7NP4QRS no muestra boletos. Integración: T29 | Manual | Aprobada | 2026-12-09 |
| RF-34 | Obligatorio | T6 | Manual: ZZZZZZZZ muestra «No se encontró la compra.» Integración: T29 | Manual | Aprobada | 2026-12-09 |
| RF-35 | Obligatorio | T12 | Unitaria e integración: `RF-35: un error inesperado responde 500 INTERNAL_ERROR sin trazas` (el cuerpo no incluye `SECRET_STACK_TOKEN` ni `stack`). Integración: `RF-35: una ruta inexistente responde con el cuerpo uniforme` (404 `NOT_FOUND`). Unitaria: `RF-35: un error de dominio responde con el cuerpo uniforme` (409 `INSUFFICIENT_CAPACITY`). Los 404 de viaje o folio y los 409 de una compra real quedan en esas tareas | Unitaria, Integración | Aprobada | 2026-12-09 |
| RF-36 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-37 | Obligatorio | T3, T7 | Manual (T3): la búsqueda exige origen, destino y fecha; el botón permanece deshabilitado si falta alguno. Manual (T7): en el recorrido, sin origen el destino sigue deshabilitado y sin fecha el botón «Buscar» también | Manual | Aprobada | 2026-12-09 |
| RF-38 | Obligatorio | T4, T7 | Manual (T4): desde un resultado se abre la compra; se capturan cantidades, contacto y un nombre por pasajero, y se envía. Manual (T7): 2 generales y 1 preferente, con pasajeros y contacto, envían y abren el folio | Manual | Aprobada | 2026-12-09 |
| RF-39 | Obligatorio | T4, T7 | Manual (T4 y T7): pedir 11 generales en el viaje de las 08:30 deja la cantidad en 10, deshabilita «+» y avisa que no se puede superar el máximo de la compra | Manual | Aprobada | 2026-12-09 |
| RF-40 | Obligatorio | T3, T4, T6, T7 | Manual (búsqueda, T3 y T7): «Buscando viajes…» y botón deshabilitado mientras carga. Manual (compra, T4 y T7): «Enviando la compra…» y formulario deshabilitado mientras carga. Manual (consulta, T6 y T7): «Consultando la compra…» con campo y botón deshabilitados. El «Cargando la compra…» del detalle lo vio T6; T7 no lo alcanzó a observar | Manual | Aprobada | 2026-12-09 |
| RF-41 | Obligatorio | T5, T7 | Manual (T5): `/purchases/AHN6PKEY` con folio y boleto. Manual (T7): `/purchases/SDWDU8R5` con folio y tres boletos. E2E: T39 | Manual | Aprobada | 2026-12-09 |
| RF-42 | Obligatorio | T2, T5, T7 | T2: `RF-42: muestra cupo insuficiente en español`; `RF-42: muestra viaje ya salido en español`; `RF-42: muestra datos inválidos en español`. T5 y T7 manual: la compra muestra «No hay cupo suficiente.», «El viaje ya salió.» y «Los datos son inválidos.» sin folio. Pruebas de pantalla: T35 | Unitaria, Manual | Aprobada | 2026-12-09 |
| RF-43 | Obligatorio | T6, T7 | Manual (T6): `/purchases` abre K7XM4QPA. Manual (T7): el mismo formulario abre SDWDU8R5, K7XM4QPA, B7NP4QRS y ZZZZZZZZ. E2E: T39 | Manual | Aprobada | 2026-12-09 |
| RF-44 | Obligatorio | T17 | Unitaria: `RF-44: rechaza en modo decline` (`PAYMENT_SIMULATION_MODE=decline` → `DECLINED`) | Unitaria | Aprobada | 2026-12-09 |
| RF-45 | Obligatorio | T17 | Unitaria: `RF-45: aprueba por defecto` (sin la variable y con `approve` → `APPROVED`) | Unitaria | Aprobada | 2026-12-09 |
| RF-46 | Obligatorio | T20 | Unitaria: `RF-46: la huella no contiene el token en claro` (el SHA-256 hex de 64 caracteres de la solicitud con token `tok_live_Secret-Payment-Token` no incluye ese token; el JSON canónico solo lleva el SHA-256 del token). Persistirla en la compra sigue en T22 | Unitaria | Aprobada | 2026-12-09 |
| RF-47 | Obligatorio | T13 | Integración: `RF-47: solo orígenes con viajes futuros, incluidos agotados` (`GET /origins` devuelve Mérida `America/Merida`, cuyo único viaje futuro está agotado, y Cancún `America/Cancun`, con cupo; no devuelve Campeche, que solo tiene viajes ya salidos, ni Progreso, que no tiene viajes) | Integración | Aprobada | 2026-12-09 |
| RF-48 | Obligatorio | T13 | Integración: `RF-48: destinos del origen` (Mérida → Campeche por el viaje futuro agotado, sin Cancún porque ese viaje ya salió; Cancún → Mérida; Campeche → lista vacía). `origen inexistente → lista vacía` (Marte → 200 `[]`). `falta origin → 400` (sin parámetro y `origin` vacío → 400 `VALIDATION_ERROR`, `details: [{ field: "origin", message: "no debe estar vacío" }]`). La búsqueda vacía de RF-49 quedó cubierta en T14 | Integración | Aprobada | 2026-12-09 |
| RF-49 | Obligatorio | T3, T14 | Manual (T3): Mérida → Cancún el 2026-12-09 muestra «No hay viajes para ese origen, destino y fecha.» Integración (T14): `RF-49: sin coincidencias o lugar inexistente → lista vacía` (día sin viajes, origen «Marte», destino «Marte» y fecha de hace tres días → 200 `[]`) | Manual, Integración | Aprobada | 2026-12-09 |
| RF-50 | Obligatorio | T3, T7 | Manual (T3 y T7): el origen se elige de una lista; Mérida solo ofrece Campeche y Cancún | Manual | Aprobada | 2026-12-09 |
| RF-51 | Obligatorio | T20 | Unitaria: `RF-51: el orden de los tipos y los tipos en cero no cambian la huella` (reordenar tipos, un tipo en 0 con pasajero, y espacios, mayúsculas o NFC dan el mismo SHA-256), `RF-51: otro pasajero, cantidad o token sí la cambian` (otro nombre, el orden de los pasajeros, la cantidad, el token, el viaje, el nombre de contacto y el correo cambian la huella). El reintento con la misma clave sigue en T27 | Unitaria | Aprobada | 2026-12-09 |
| RF-52 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-53 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-54 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-55 | Obligatorio | T5, T7 | Manual (T5): rechazo con folio ECFE59NB, sin boletos. Manual (T7): «El pago fue rechazado», «No se realizó ningún cobro y no se emitieron boletos.» y folio CZ2VSVVA en segundo plano, sin boletos. Prueba de pantalla: T35 | Manual | Aprobada | 2026-12-09 |
| RF-56 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-57 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-58 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-59 | Obligatorio | T17 | Unitaria: `RF-59: lanza error en modo fail` (`PAYMENT_SIMULATION_MODE=fail` rechaza la promesa de `charge`) | Unitaria | Aprobada | 2026-12-09 |
| RF-60 | Obligatorio | T18 | Unitaria: `RF-60: recorta y pasa a mayúsculas` (`  k7xm4qpa  ` → `K7XM4QPA`). La consulta con minúsculas y espacios sigue en T29 | Unitaria | Aprobada | 2026-12-09 |
| RF-61 | Obligatorio | T4, T7 | Manual (T4 y T7): el desglose y el total se actualizan antes de enviar (2 generales y 1 preferente = $2,250.00; 1 general = $650.00) | Manual | Aprobada | 2026-12-09 |
| RF-62 | Obligatorio | T18 | Unitaria: `RF-62: s***@gmail.com` (`sebastian@gmail.com` → `s***@gmail.com`; primer carácter local, `***` y dominio completo) | Unitaria | Aprobada | 2026-12-09 |
| RF-63 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-64 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-65 | Obligatorio | T19 | Unitaria: `RF-65: " ana   lópez " → "ANA LÓPEZ"` (recorte, espacios internos a uno y mayúsculas con acento), `RF-65: formas Unicode equivalentes quedan iguales` (NFC y NFD de lópez → `LÓPEZ`), `RF-65: solo espacios → vacío` (nombre y correo), `RF-65: correo en minúsculas` (`  Ana@Example.COM  ` → `ana@example.com`). El DTO que normaliza antes de validar sigue en T21 | Unitaria | Aprobada | 2026-12-09 |
| RF-66 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-67 | Obligatorio | T8 | Comando: índice único (`channel`, `idempotencyKey`). La misma clave en web y punto de venta como dos compras: T27 | Comando | Aprobada | 2026-12-09 |
| RF-68 | Obligatorio | T3, T7 | Manual (T3 y T7): `min` del día actual (2026-12-09); la fecha 2026-12-08 deja el campo inválido, el botón deshabilitado y «No puedes elegir una fecha anterior a hoy.» | Manual | Aprobada | 2026-12-09 |
| RF-69 | Obligatorio | T5, T7 | Manual (T5 y T7): «Intentar de nuevo» conserva 1 general, pasajero y contacto «Luis Pérez», luis@example.com y total $650.00. T7 no observó la clave nueva; queda en T32. Prueba de pantalla: T35 | Manual | Aprobada | 2026-12-09 |
| RF-70 | Obligatorio | — | — | — | Sin cobertura | — |
| RNF-1 | Obligatorio | T10 | Integración: los `CHECK` `available >= 0` y `available <= capacity` rechazan filas inválidas (las dos pruebas de RF-27). La prueba de concurrencia por ambos canales queda en T31 | Integración | Aprobada | 2026-12-09 |
| RNF-2 | Obligatorio | — | — | — | Sin cobertura | — |
| RNF-3 | Obligatorio | T2 | `RNF-3: la navegación está en español`; `RNF-3: un código desconocido se explica en español` | Unitaria | Aprobada | 2026-12-09 |
| RNF-4 | Obligatorio | — | — | — | Sin cobertura | — |
