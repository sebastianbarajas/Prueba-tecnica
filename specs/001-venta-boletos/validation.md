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
> T34, T35 ni T39. El resto sigue en `Sin cobertura`.

| RF | Prioridad | Tarea | Prueba / verificación | Tipo | Resultado | Fecha |
| -- | --------- | ----- | --------------------- | ---- | --------- | ----- |
| RF-1 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-2 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-3 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-4 | Obligatorio | T3 | Manual: cada resultado de Mérida → Cancún el 2026-12-10 muestra tipo, precio en MXN y lugares disponibles | Manual | Aprobada | 2026-12-09 |
| RF-5 | Obligatorio | T3 | Manual: el viaje de las 16:00 aparece como «Agotado»; el de las 11:00, con lugares, no | Manual | Aprobada | 2026-12-09 |
| RF-6 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-7 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-8 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-9 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-10 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-11 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-12 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-13 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-14 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-15 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-16 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-17 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-18 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-19 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-20 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-21 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-22 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-23 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-24 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-25 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-26 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-27 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-28 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-29 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-30 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-31 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-32 | Obligatorio | T6 | Manual: K7XM4QPA muestra estado Confirmada, viaje Mérida → Cancún, contacto PASAJERO DE EJEMPLO, correo p***@example.com, total $1,300.00 y canal Web. Integración: T29 | Manual | Aprobada | 2026-12-09 |
| RF-33 | Obligatorio | T6 | Manual: K7XM4QPA muestra «General · GENERAL 1» y «General · GENERAL 2» con identificador; B7NP4QRS no muestra boletos. Integración: T29 | Manual | Aprobada | 2026-12-09 |
| RF-34 | Obligatorio | T6 | Manual: ZZZZZZZZ muestra «No se encontró la compra.» Integración: T29 | Manual | Aprobada | 2026-12-09 |
| RF-35 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-36 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-37 | Obligatorio | T3, T7 | Manual (T3): la búsqueda exige origen, destino y fecha; el botón permanece deshabilitado si falta alguno. Manual (T7): en el recorrido, sin origen el destino sigue deshabilitado y sin fecha el botón «Buscar» también | Manual | Aprobada | 2026-12-09 |
| RF-38 | Obligatorio | T4, T7 | Manual (T4): desde un resultado se abre la compra; se capturan cantidades, contacto y un nombre por pasajero, y se envía. Manual (T7): 2 generales y 1 preferente, con pasajeros y contacto, envían y abren el folio | Manual | Aprobada | 2026-12-09 |
| RF-39 | Obligatorio | T4, T7 | Manual (T4 y T7): pedir 11 generales en el viaje de las 08:30 deja la cantidad en 10, deshabilita «+» y avisa que no se puede superar el máximo de la compra | Manual | Aprobada | 2026-12-09 |
| RF-40 | Obligatorio | T3, T4, T6, T7 | Manual (búsqueda, T3 y T7): «Buscando viajes…» y botón deshabilitado mientras carga. Manual (compra, T4 y T7): «Enviando la compra…» y formulario deshabilitado mientras carga. Manual (consulta, T6 y T7): «Consultando la compra…» con campo y botón deshabilitados. El «Cargando la compra…» del detalle lo vio T6; T7 no lo alcanzó a observar | Manual | Aprobada | 2026-12-09 |
| RF-41 | Obligatorio | T5, T7 | Manual (T5): `/purchases/AHN6PKEY` con folio y boleto. Manual (T7): `/purchases/SDWDU8R5` con folio y tres boletos. E2E: T39 | Manual | Aprobada | 2026-12-09 |
| RF-42 | Obligatorio | T2, T5, T7 | T2: `RF-42: muestra cupo insuficiente en español`; `RF-42: muestra viaje ya salido en español`; `RF-42: muestra datos inválidos en español`. T5 y T7 manual: la compra muestra «No hay cupo suficiente.», «El viaje ya salió.» y «Los datos son inválidos.» sin folio. Pruebas de pantalla: T35 | Unitaria, Manual | Aprobada | 2026-12-09 |
| RF-43 | Obligatorio | T6, T7 | Manual (T6): `/purchases` abre K7XM4QPA. Manual (T7): el mismo formulario abre SDWDU8R5, K7XM4QPA, B7NP4QRS y ZZZZZZZZ. E2E: T39 | Manual | Aprobada | 2026-12-09 |
| RF-44 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-45 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-46 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-47 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-48 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-49 | Obligatorio | T3 | Manual: Mérida → Cancún el 2026-12-09 muestra «No hay viajes para ese origen, destino y fecha.» | Manual | Aprobada | 2026-12-09 |
| RF-50 | Obligatorio | T3, T7 | Manual (T3 y T7): el origen se elige de una lista; Mérida solo ofrece Campeche y Cancún | Manual | Aprobada | 2026-12-09 |
| RF-51 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-52 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-53 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-54 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-55 | Obligatorio | T5, T7 | Manual (T5): rechazo con folio ECFE59NB, sin boletos. Manual (T7): «El pago fue rechazado», «No se realizó ningún cobro y no se emitieron boletos.» y folio CZ2VSVVA en segundo plano, sin boletos. Prueba de pantalla: T35 | Manual | Aprobada | 2026-12-09 |
| RF-56 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-57 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-58 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-59 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-60 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-61 | Obligatorio | T4, T7 | Manual (T4 y T7): el desglose y el total se actualizan antes de enviar (2 generales y 1 preferente = $2,250.00; 1 general = $650.00) | Manual | Aprobada | 2026-12-09 |
| RF-62 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-63 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-64 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-65 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-66 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-67 | Obligatorio | — | — | — | Sin cobertura | — |
| RF-68 | Obligatorio | T3, T7 | Manual (T3 y T7): `min` del día actual (2026-12-09); la fecha 2026-12-08 deja el campo inválido, el botón deshabilitado y «No puedes elegir una fecha anterior a hoy.» | Manual | Aprobada | 2026-12-09 |
| RF-69 | Obligatorio | T5, T7 | Manual (T5 y T7): «Intentar de nuevo» conserva 1 general, pasajero y contacto «Luis Pérez», luis@example.com y total $650.00. T7 no observó la clave nueva; queda en T32. Prueba de pantalla: T35 | Manual | Aprobada | 2026-12-09 |
| RF-70 | Obligatorio | — | — | — | Sin cobertura | — |
| RNF-1 | Obligatorio | — | — | — | Sin cobertura | — |
| RNF-2 | Obligatorio | — | — | — | Sin cobertura | — |
| RNF-3 | Obligatorio | T2 | `RNF-3: la navegación está en español`; `RNF-3: un código desconocido se explica en español` | Unitaria | Aprobada | 2026-12-09 |
| RNF-4 | Obligatorio | — | — | — | Sin cobertura | — |
