# Constitución del proyecto

> Estado: **Aprobada** (2026-12-08). Enmienda del Plan (2026-12-09): pruebas dentro de cada paquete (puntos 2 y 4; DEC-001).

1. **Stack:** TypeScript en modo `strict` en todas las capas: React con Next.js y Tailwind CSS para los estilos (cliente web), NestJS (API) y Prisma sobre PostgreSQL (datos). Todo el entorno local se levanta con Docker. Las versiones, librerías auxiliares y la estrategia de concurrencia se fijan en el Plan.
2. **Estructura:** el código vive en `src/backend`, `src/frontend` y `src/database` (esquema, migraciones y seed). Las pruebas viven dentro de cada paquete (`src/backend/test/{unit,integration,concurrency}` y `src/frontend/test/unit`); la única E2E vive en `tests/e2e`. No se crean otras carpetas raíz sin justificarlo en el Plan.
3. **Idioma:** código e identificadores en inglés. Documentación, mensajes de error de la API y textos de la interfaz en español.
4. **Integridad del cupo (no negociable):** la base de datos es la fuente de verdad. Ninguna combinación de solicitudes concurrentes, venga del canal que venga, puede vender más lugares que la capacidad del viaje (ni de un tipo de boleto). Se demuestra con una prueba en `src/backend/test/concurrency`.
5. **Atomicidad:** la compra, sus boletos y el descuento de cupo se confirman o se revierten juntos. Un pago fallido no deja boletos emitidos. El folio es único y lo garantiza una restricción de la base de datos.
6. **Capas:** el frontend solo habla con la API. La lógica de negocio vive en servicios del backend, no en controladores ni en la UI. Solo el backend accede a los datos, siempre mediante Prisma.
7. **API:** toda entrada se valida en el borde. Los errores usan un código HTTP acorde y un cuerpo uniforme, y nunca exponen trazas internas.
8. **Pruebas:** primero se escriben las pruebas (TDD). Cada RF `[Obligatorio]` tiene al menos una prueba automatizada o verificación registrada en `validation.md`. Hay una sola prueba E2E del flujo principal, en `tests/e2e`.
9. **Calidad:** antes de cerrar una tarea, lint, formateo y la suite completa deben pasar. Nada de `any` sin justificar.
10. **Límites:** sin sobreingeniería. Un backend, un frontend y una base de datos. El pago se simula detrás de una interfaz reemplazable. No hay autenticación, colas, cachés ni servicios extra salvo que un RF lo exija y se apruebe.
11. **Configuración:** la configuración va en variables de entorno, documentadas en `.env.example`. Nada sensible se versiona.
