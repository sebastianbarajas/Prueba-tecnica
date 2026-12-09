# Spec 001 — Venta de boletos de viaje con cupo limitado

> Estado: **Aprobada** (2026-12-08), incluidos los cambios de la Clarificación
> y los ajustes del Plan (RF-52 precisado, RF-70 añadido; RF-38, RF-44, RF-45
> y RF-59 adaptados al modo de pago simulado configurable; RF-65 ampliado con
> la normalización de nombres y correo).
> Fuentes: `docs/enunciado.md`, `docs/constitution.md`, entrevista de requisitos.

## Contexto y objetivo

Se necesita vender boletos para viajes con capacidad limitada por dos canales
que operan al mismo tiempo sobre el mismo cupo: un cliente web de autoservicio
y un punto de venta operado por un cajero, con el cobro a través de un
proveedor de pago externo (simulado). El objetivo es que un usuario pueda
buscar un viaje, comprar uno o varios boletos, recibir un folio y consultar
después el estado de su compra, sin que ninguna combinación de compras
simultáneas venda más lugares de los que existen ni cobre dos veces la misma
compra.

## Usuarios / actores

- **Cliente web:** persona anónima que busca y compra desde la interfaz web.
- **Cajero:** opera el punto de venta y compra en nombre de un cliente. No tiene
  interfaz propia en esta entrega; usa la API directamente.
- **Proveedor de pago (simulado):** aprueba o rechaza el cobro de una compra.

## Historias de usuario

- H1: Como cliente web quiero buscar viajes por origen, destino y fecha para
  elegir uno con lugares disponibles.
- H2: Como cliente web quiero comprar boletos de uno o varios tipos, indicando
  el nombre de cada pasajero, para obtener un folio que respalde mi compra.
- H3: Como cajero quiero registrar una compra para un cliente para venderle
  lugares del mismo cupo que usa el canal web.
- H4: Como comprador quiero consultar mi compra por folio para conocer su
  estado y sus boletos.
- H5: Como comprador quiero que un doble clic o un reintento no repita la
  compra para que no se me cobre dos veces.

## Requisitos funcionales (criterios de aceptación en EARS)

Prioridad: `[Obligatorio]` lo exige el enunciado, el flujo principal o una
decisión del desarrollador; `[Deseable]` mejora si hay tiempo.

> Los tipos de boleto (RF-8, RF-9, RF-11) son deseables según el enunciado
> (§3.4), pero se marcan `[Obligatorio]` por decisión del desarrollador.

### Búsqueda y disponibilidad

- RF-1 [Obligatorio]: CUANDO se solicite una búsqueda con origen, destino y
  fecha, EL SISTEMA devolverá los viajes con ese origen y destino cuya salida
  ocurra en esa fecha (día completo), interpretada en la zona horaria del
  origen.
- RF-2 [Obligatorio]: SI falta el origen, el destino o la fecha, o alguno tiene
  un formato inválido, ENTONCES EL SISTEMA rechazará la búsqueda con un error de
  validación.
- RF-3 [Obligatorio]: EL SISTEMA excluirá de los resultados de búsqueda los
  viajes cuya hora de salida ya pasó.
- RF-4 [Obligatorio]: EL SISTEMA incluirá en cada resultado de búsqueda los
  tipos de boleto del viaje con su precio y sus lugares disponibles.
- RF-5 [Obligatorio]: MIENTRAS un viaje no tenga lugares disponibles en ningún
  tipo de boleto, EL SISTEMA lo mostrará en los resultados marcado como agotado.
- RF-6 [Obligatorio]: CUANDO se consulte un viaje, EL SISTEMA devolverá su
  origen, destino, fecha y hora de salida en la hora local del origen, sus
  tipos de boleto con precio y lugares disponibles, y su máximo de boletos por
  compra.
- RF-7 [Obligatorio]: SI el viaje consultado no existe, ENTONCES EL SISTEMA
  responderá que no fue encontrado.
- RF-47 [Obligatorio]: CUANDO se soliciten los orígenes disponibles, EL SISTEMA
  devolverá los orígenes que tengan al menos un viaje cuya salida no ha pasado,
  aunque esté agotado.
- RF-48 [Obligatorio]: CUANDO se soliciten los destinos de un origen, EL SISTEMA
  devolverá los destinos que tengan al menos un viaje desde ese origen cuya
  salida no ha pasado, aunque esté agotado.
- RF-49 [Obligatorio]: SI una búsqueda con filtros válidos no coincide con
  ningún viaje, incluso porque el origen o el destino no existen, ENTONCES EL
  SISTEMA devolverá una lista vacía sin error.

### Viajes y tipos de boleto

- RF-8 [Obligatorio]: EL SISTEMA ofrecerá en cada viaje al menos un tipo de
  boleto, cada uno con capacidad y precio propios.
- RF-9 [Obligatorio]: EL SISTEMA considerará como capacidad del viaje la suma de
  las capacidades de sus tipos de boleto.
- RF-10 [Obligatorio]: EL SISTEMA definirá en cada viaje un máximo de boletos
  por compra, con valor por defecto de 10.

### Registro de una compra

- RF-11 [Obligatorio]: EL SISTEMA aceptará en una misma compra boletos de uno o
  varios tipos del mismo viaje.
- RF-12 [Obligatorio]: CUANDO se solicite una compra válida con cupo suficiente
  y el pago sea aprobado, EL SISTEMA registrará la compra en estado *confirmada*
  con un boleto por cada lugar solicitado.
- RF-13 [Obligatorio]: EL SISTEMA asignará a cada compra registrada un folio
  único y no predecible: 8 caracteres generados al azar, en mayúsculas, de un
  alfabeto alfanumérico sin caracteres ambiguos (sin `0`, `O`, `1`, `I` ni
  `L`), nunca secuencial.
- RF-14 [Obligatorio]: EL SISTEMA asignará a cada boleto un identificador único,
  su tipo de boleto y el nombre de su pasajero.
- RF-15 [Obligatorio]: EL SISTEMA calculará el total de la compra como la suma
  de precio por cantidad de cada tipo solicitado.
- RF-16 [Obligatorio]: EL SISTEMA enviará al proveedor de pago el total de la
  compra como monto a cobrar.
- RF-17 [Obligatorio]: EL SISTEMA registrará en cada compra su canal (web o
  punto de venta) según el punto de entrada que la recibe, sin aceptar ese dato
  del cliente.

### Validación y rechazos de una compra

- RF-18 [Obligatorio]: SI falta el nombre o el correo de contacto, o el correo
  tiene un formato inválido, ENTONCES EL SISTEMA rechazará la compra con un
  error de validación.
- RF-19 [Obligatorio]: SI la cantidad de nombres de pasajero no coincide con la
  cantidad de boletos solicitados, o algún nombre está vacío, ENTONCES EL
  SISTEMA rechazará la compra con un error de validación.
- RF-20 [Obligatorio]: SI alguna cantidad solicitada no es un entero mayor o
  igual a cero, o algún tipo de boleto no pertenece al viaje, ENTONCES EL
  SISTEMA rechazará la compra con un error de validación.
- RF-63 [Obligatorio]: SI el total de boletos solicitados es cero, ENTONCES EL
  SISTEMA rechazará la compra con un error de validación.
- RF-64 [Obligatorio]: SI un mismo tipo de boleto aparece más de una vez en la
  solicitud, ENTONCES EL SISTEMA rechazará la compra con un error de
  validación.
- RF-65 [Obligatorio]: EL SISTEMA normalizará los nombres y el correo antes de
  validarlos y guardarlos: eliminará los espacios exteriores de ambos, reducirá
  a uno los espacios internos repetidos de los nombres, normalizará los nombres
  a la forma Unicode NFC y los convertirá a mayúsculas, y convertirá el correo
  a minúsculas, de modo que un valor formado solo por espacios cuente como
  vacío.
- RF-66 [Obligatorio]: SI un nombre excede 100 caracteres o el correo excede 254
  caracteres, ENTONCES EL SISTEMA rechazará la compra con un error de
  validación.
- RF-21 [Obligatorio]: SI el total de boletos solicitados excede el máximo por
  compra del viaje, ENTONCES EL SISTEMA rechazará la compra con un error de
  validación.
- RF-22 [Obligatorio]: SI el viaje de la compra no existe, ENTONCES EL SISTEMA
  rechazará la compra indicando que no fue encontrado.
- RF-23 [Obligatorio]: SI la hora de salida del viaje ya pasó al recibir la
  compra, ENTONCES EL SISTEMA rechazará la compra sin registrarla.
- RF-24 [Obligatorio]: SI algún tipo de boleto solicitado no tiene lugares
  suficientes, ENTONCES EL SISTEMA rechazará la compra completa con un error de
  conflicto, sin registrarla.
- RF-25 [Obligatorio]: SI no hay lugares suficientes para la compra, ENTONCES EL
  SISTEMA no procesará el cobro.
- RF-26 [Obligatorio]: SI el proveedor de pago rechaza el cobro, ENTONCES EL
  SISTEMA registrará la compra en estado *rechazada*, sin boletos y sin
  descontar lugares.
- RF-54 [Obligatorio]: CUANDO una compra quede registrada como *rechazada*, EL
  SISTEMA responderá con la compra (folio y estado), no con el cuerpo de error
  de RF-35.

### Concurrencia

- RF-27 [Obligatorio]: SI varias compras simultáneas, de cualquier canal,
  compiten por los mismos lugares, ENTONCES EL SISTEMA confirmará solo las que
  quepan en la capacidad de cada tipo de boleto y rechazará el resto según
  RF-24.
- RF-56 [Obligatorio]: MIENTRAS una compra esté en proceso de cobro, EL SISTEMA
  considerará ocupados sus lugares para cualquier otra compra.
- RF-57 [Obligatorio]: CUANDO el proveedor de pago rechace el cobro de una
  compra, EL SISTEMA liberará de inmediato los lugares que esa compra tenía
  ocupados.

### Solicitudes duplicadas

- RF-28 [Obligatorio]: SI una solicitud de compra no incluye una clave de
  idempotencia, ENTONCES EL SISTEMA la rechazará con un error de validación.
- RF-29 [Obligatorio]: CUANDO llegue una solicitud de compra con una clave de
  idempotencia ya utilizada y los mismos datos, EL SISTEMA devolverá la compra
  original sin cobrar ni descontar lugares de nuevo.
- RF-30 [Obligatorio]: SI llega una solicitud de compra con una clave de
  idempotencia ya utilizada y datos distintos, ENTONCES EL SISTEMA la rechazará
  con un error de conflicto.
- RF-31 [Obligatorio]: SI llegan simultáneamente varias solicitudes con la misma
  clave de idempotencia, ENTONCES EL SISTEMA registrará como máximo una compra.
- RF-51 [Obligatorio]: EL SISTEMA considerará como datos de una solicitud de
  compra, para RF-29 y RF-30, el viaje, la cantidad por tipo de boleto, el
  contacto, los nombres de pasajero y el dato de pago simulado.
- RF-67 [Obligatorio]: EL SISTEMA tratará las claves de idempotencia de forma
  independiente por canal, de modo que la misma clave recibida por la web y por
  el punto de venta corresponda a compras distintas.
- RF-52 [Obligatorio]: EL SISTEMA ligará una clave de idempotencia a una compra
  solo cuando la compra quede registrada (*confirmada* o *rechazada*); mientras
  esa compra esté en proceso de cobro, la clave quedará reservada y no podrá
  iniciar otra compra.
- RF-70 [Obligatorio]: SI llega una solicitud de compra con una clave de
  idempotencia cuya compra sigue en proceso de cobro, ENTONCES EL SISTEMA la
  rechazará con un error de conflicto, sin registrar otra compra ni procesar
  otro cobro.
- RF-53 [Obligatorio]: SI el intento anterior con una clave de idempotencia
  terminó en error sin registrar compra, ENTONCES EL SISTEMA procesará la nueva
  solicitud con esa clave como una compra nueva.

### Consulta de una compra

- RF-32 [Obligatorio]: CUANDO se consulte una compra por folio, EL SISTEMA
  devolverá su estado, viaje, nombre de contacto, correo de contacto
  enmascarado, total y canal.
- RF-33 [Obligatorio]: MIENTRAS la compra esté *confirmada*, EL SISTEMA incluirá
  en la consulta sus boletos con identificador, tipo y pasajero.
- RF-34 [Obligatorio]: SI el folio consultado no existe, ENTONCES EL SISTEMA
  responderá que no fue encontrado.
- RF-60 [Obligatorio]: CUANDO se consulte una compra por folio, EL SISTEMA
  ignorará los espacios exteriores y la diferencia entre mayúsculas y
  minúsculas del folio recibido.
- RF-62 [Obligatorio]: EL SISTEMA enmascarará el correo de contacto mostrando
  solo el primer carácter de la parte local, seguido de `***` y del dominio
  completo (por ejemplo, `s***@gmail.com`).

### Errores

- RF-35 [Obligatorio]: EL SISTEMA responderá cada error (solicitud que no
  registra ni devuelve un recurso) con un código HTTP acorde y un cuerpo
  uniforme con un código estable en inglés y un mensaje en español, sin trazas
  internas.

### Pago simulado

- RF-36 [Obligatorio]: EL SISTEMA exigirá en cada solicitud de compra un dato de
  pago simulado.
- RF-44 [Obligatorio]: MIENTRAS el modo de pago simulado configurado sea
  *rechazo*, EL SISTEMA hará que el proveedor simulado rechace los cobros.
- RF-45 [Obligatorio]: MIENTRAS el modo de pago simulado configurado sea
  *aprobación* (valor por defecto), EL SISTEMA hará que el proveedor simulado
  apruebe los cobros.
- RF-58 [Obligatorio]: SI el proveedor de pago falla o no responde dentro de un
  tiempo límite, ENTONCES EL SISTEMA registrará la compra en estado *rechazada*,
  sin boletos, y liberará sus lugares.
- RF-59 [Obligatorio]: MIENTRAS el modo de pago simulado configurado sea
  *falla*, EL SISTEMA hará que el proveedor simulado falle técnicamente.
- RF-46 [Obligatorio]: EL SISTEMA no almacenará en claro el dato de pago
  simulado; solo conservará una huella no reversible para comparar reintentos
  (RF-51).

### Interfaz web

- RF-37 [Obligatorio]: EL SISTEMA permitirá en la interfaz web buscar viajes con
  origen, destino y fecha obligatorios.
- RF-68 [Obligatorio]: EL SISTEMA impedirá en la interfaz web elegir una fecha
  de búsqueda anterior al día actual.
- RF-38 [Obligatorio]: EL SISTEMA permitirá en la interfaz web elegir un viaje,
  indicar la cantidad de cada tipo de boleto, capturar el contacto y el nombre
  de cada pasajero, y enviar la compra.
- RF-39 [Obligatorio]: EL SISTEMA impedirá en la interfaz web seleccionar más
  boletos que el máximo por compra del viaje.
- RF-61 [Obligatorio]: EL SISTEMA mostrará en la interfaz web, antes de enviar
  la compra, el desglose de precio por cantidad de cada tipo de boleto y el
  total.
- RF-40 [Obligatorio]: MIENTRAS una búsqueda, compra o consulta esté en curso,
  EL SISTEMA mostrará un estado de carga y no permitirá reenviar la misma
  acción.
- RF-41 [Obligatorio]: CUANDO una compra quede *confirmada*, EL SISTEMA mostrará
  en la interfaz web su folio y sus boletos.
- RF-42 [Obligatorio]: SI una compra falla sin registrarse, ENTONCES EL SISTEMA
  mostrará en la interfaz web un mensaje en español con la causa (cupo
  insuficiente, viaje ya salido o datos inválidos).
- RF-55 [Obligatorio]: CUANDO una compra quede *rechazada*, EL SISTEMA mostrará
  en la interfaz web, como mensaje principal, que el pago fue rechazado, no se
  realizó ningún cobro y no se emitieron boletos, y mostrará el folio en
  segundo plano como referencia para soporte.
- RF-69 [Obligatorio]: CUANDO una compra quede *rechazada*, EL SISTEMA ofrecerá
  en la interfaz web intentar de nuevo conservando los datos capturados, como
  un intento nuevo con una clave de idempotencia nueva.
- RF-43 [Obligatorio]: EL SISTEMA permitirá en la interfaz web consultar una
  compra por folio.
- RF-50 [Obligatorio]: EL SISTEMA permitirá en la interfaz web elegir el origen
  de una lista y, CUANDO se elija, ofrecerá en la lista de destinos solo los
  destinos de ese origen (RF-47, RF-48).

## Requisitos no funcionales

- RNF-1 Integridad del cupo: ninguna combinación de compras concurrentes, de uno
  o ambos canales, vende más lugares que la capacidad de un tipo de boleto (y
  por tanto del viaje). Se demuestra con una prueba automatizada de concurrencia
  que lanza compras simultáneas por ambos canales.
- RNF-2 Atomicidad: una compra confirmada, sus boletos y el descuento de lugares
  se registran juntos o no se registra ninguno.
- RNF-3 Idioma: mensajes de error y textos de la interfaz en español.
- RNF-4 Seguridad: como no hay autenticación, cualquiera que conozca un folio
  puede consultar esa compra; el folio no predecible (RF-13) es la única
  protección de esos datos. Probar folios masivamente sigue siendo posible
  mientras no se limite la frecuencia de peticiones (postergado).

## Casos límite

- Quedan 2 lugares de un tipo y se piden 3: se rechaza la compra completa, sin
  cobro y sin registro (RF-24, RF-25).
- Compra mixta en la que hay lugares generales pero faltan preferentes: se
  rechaza todo (RF-24).
- Dos compras simultáneas, una web y otra del cajero, por el último lugar: solo
  una se confirma (RF-27).
- Queda 1 lugar, la compra A lo ocupa mientras se cobra y llega la compra B: B
  se rechaza por cupo; si el pago de A falla, el lugar se libera y B puede
  reintentar con su misma clave (RF-56, RF-57, RF-53).
- Doble clic o reintento tras un *timeout* con la misma clave: se devuelve la
  compra original (RF-29, RF-31).
- Reintento con la misma clave mientras el primer intento sigue cobrando:
  conflicto; cuando el primero termina, el reintento recibe la compra original
  (RF-70, RF-29).
- Tras un pago rechazado, un nuevo intento es una compra nueva con una clave
  nueva y genera otro folio (RF-26, RF-29).
- Reintento con la misma clave tras un rechazo por cupo insuficiente: se
  procesa como compra nueva y puede confirmarse si se liberó cupo (RF-52,
  RF-53).
- Misma clave, mismos datos de compra y otro dato de pago: conflicto (RF-30,
  RF-51).
- Consultar el folio de una compra rechazada: se ve el estado *rechazada* y no
  hay boletos (RF-32, RF-33).
- Comprar un viaje cuya salida ya pasó enviando la petición directamente a la
  API: se rechaza aunque la interfaz no lo muestre (RF-23).
- Una compra recibida un segundo antes de la salida: se procesa completa aunque
  la hora de salida pase durante el cobro (RF-23).
- Búsqueda directa a la API con una fecha pasada: lista vacía, porque esos
  viajes ya salieron (RF-3, RF-49).
- Compra mixta con "2 generales y 0 preferentes": válida; con todos los tipos
  en 0: error de validación (RF-20, RF-63).
- La web y el punto de venta piden el último lugar al mismo tiempo, cada uno
  con su clave: solo uno lo ocupa; el otro se rechaza sin cobro (RF-27, RF-56,
  RF-25, RF-67).
- Búsqueda directa a la API con un origen inexistente ("Marte"): lista vacía,
  no error; el 404 se reserva para recursos pedidos por identificador (RF-49,
  RF-7, RF-34).
- Un origen cuyos viajes ya salieron todos: no aparece en la lista de orígenes
  (RF-47).
- Un viaje con todos los generales vendidos y preferentes libres: aparece con
  lugares disponibles, no como agotado (RF-5, RF-9).
- La disponibilidad cambia entre la búsqueda y la compra: la compra se valida
  contra el cupo vigente al confirmar, y la interfaz informa del conflicto
  (RF-24, RF-42).
- El proveedor de pago no responde a tiempo: la compra queda *rechazada* y sus
  lugares se liberan; nunca quedan lugares retenidos ni boletos sin cobro
  aprobado (RF-58, RF-57).
- Pago rechazado: la respuesta es la compra *rechazada* con su folio, no un
  error; la interfaz destaca que no hubo cobro, muestra el folio solo como
  referencia para soporte y permite reintentar sin volver a capturar los datos
  (RF-54, RF-55, RF-69).

## Supuestos

- Los viajes y sus tipos de boleto se cargan desde datos iniciales (seed).
- Los precios están en una sola moneda (MXN) y son mayores que cero.
- Se vende hasta la hora exacta de salida, sin corte previo.
- Cada origen tiene una zona horaria conocida; las fechas y horas de salida se
  expresan en la hora local del origen.
- El canal registrado no es confiable mientras no haya autenticación
  (limitación aceptada en DEC-003).
- El modo de pago simulado (aprobación, rechazo o falla) es global y se cambia
  por configuración reiniciando el backend; la interfaz envía un dato de pago
  fijo en lugar de capturarlo (DEC-018).

## Fuera de alcance

- Autenticación de usuarios y del cajero (postergada).
- Alta, edición o baja de viajes y tipos de boleto (solo seed).
- Interfaz propia del punto de venta.
- Reservas previas con expiración.
- Cancelaciones, reembolsos y cambios de una compra.
- Venta parcial cuando el cupo no alcanza.
- Corte de venta antes de la salida.
- Asientos numerados.
- Proveedor de pago real y notificaciones por correo.
- Estado "pendiente de verificación", reintentos hacia la pasarela y
  conciliación de cobros ambiguos (una falla técnica se trata como rechazo,
  RF-58).
- Paginación de resultados de búsqueda.

## Criterios de finalización

- Todos los RF `[Obligatorio]` figuran en `specs/001-venta-boletos/validation.md` con resultado `Aprobada`.
- La prueba de concurrencia demuestra RNF-1 con compras simultáneas por ambos
  canales.
- La única prueba E2E (Playwright) cubre el flujo principal: buscar, comprar,
  ver el folio y consultar por folio.
- Las dudas abiertas están resueltas o aceptadas como supuesto.

## Dudas abiertas

- Ninguna por ahora.
