# Auditoría Técnica Exhaustiva Pre-Producción — ProSalud

**Fecha de auditoría:** 8 de diciembre de 2026  
**Alcance:** Revisión completa en modo solo lectura (`package.json`, `next.config.ts`, `src/proxy.ts`, `prisma/schema.prisma`, 28 Route Handlers en `src/app/api/**`, 17 páginas App Router en `src/app/**`, capa de negocio en `src/lib/**` y componentes en `src/components/**`).

---

## 1. Resumen Ejecutivo y Veredicto

### Veredicto: 🔴 **BLOQUEADO PARA PRODUCCIÓN**

El sistema cuenta con una base sólida en modelado financiero (`BigInt` en centavos en cálculos críticos, snapshots de tasa y precios en documentos, HMAC-SHA256 en cookies y tokens públicos, y cero uso de `any` explícito o `@ts-ignore` en código de aplicación). Sin embargo, **no es seguro desplegarlo en producción (especialmente en el plan Hobby de Vercel y PostgreSQL gratuito)** sin corregir primero **bugs funcionales rotos entre frontend y backend**, **lecturas/escrituras previas a la autorización SSR**, **pool de conexiones sobredimensionado** y **consultas no acotadas ni indexadas** junto con **timeouts superiores al límite de 10 segundos de Vercel Hobby**.

### Conteo de hallazgos por severidad

| Severidad | Cantidad | Resumen de riesgo principal |
|---|---:|---|
| 🔴 **CRÍTICOS** | **6** | Contratos rotos (confirmación tasa BCV >35%, registro de pagos desde Ficha de Cliente, enlaces de clientes en Dashboard), pool PG `max: 10` sin singleton en prod, timeouts >10s (16s BCV / 30s import) y queries/fetches ejecutados antes de autorizar páginas SSR. |
| 🟠 **ALTOS** | **8** | Over-fetching completo sin límites en Dashboard y Cobranza, N+1 al aplicar pagos, `DELETE` en peticiones `GET`, `try/catch` faltante y falsos HTTP `200`, cálculos fuera de transacción e idempotencia ausente, Base64 en BD con incompatibilidad WEBP, rate-limit en memoria falsificable y prefetch automático de PDFs + doble sync BCV. |
| 🟡 **MEDIOS** | **7** | `cacheComponents` y `partialPrefetching` sin `'use cache'`, `proxy.ts` bloqueando `/manifest.webmanifest`, índices faltantes en PostgreSQL, `BcvRate` append-only sin retención, `<Image>` en logo estático sin `unoptimized`, `res.json()` sin `.catch()` y `useEffect` con objeto `draft` inestable. |
| 🟢 **MEJORAS** | **5** | `setState` en render de `Modal`, `sw.js` vacío en ruta `fetch`, `scryptSync` bloqueante, código muerto/sin usar y retención menor de URLs/Blobs en cliente. |
| **Total** | **26** | |

### Resultado de verificaciones estáticas (Fase 5)

- **TypeScript (`npx tsc --noEmit`):** **0 errores** (código de salida `0`).
- **ESLint (`timeout 15s ./node_modules/.bin/eslint src/app/page.tsx`):** **Expiró el tiempo límite (exit 124)** tras 15 s sin emitir salida en este entorno Linux; se recomienda validar ESLint en CI antes del despliegue.
- **Escaneo de tipos inseguros y exposición cliente:**
  - `NEXT_PUBLIC_*`: **0 ocurrencias** en `src/`.
  - `@ts-ignore`, `@ts-expect-error`, `: any`, `as any`: **0 ocurrencias** en código propio de `src/` (solo en tipos autogenerados dentro de `src/generated/prisma/`).
  - Variables de entorno detectadas en `src/`: `DATABASE_URL` (`src/lib/prisma.ts:L11`), `AUTH_SECRET` (`src/lib/auth/session.ts:L16`, `src/lib/whatsapp/public-doc-token.ts:L13`), `NODE_ENV` (`src/lib/auth/cookies.ts:L9`, `src/lib/prisma.ts:L46`), `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` (`src/lib/auth/seed.ts:L18-L20`). En el `.env` actual solo están presentes `DATABASE_URL` y `AUTH_SECRET`.

---

### Fase 1: Mapeo del Sistema (Stack e Inventario)

#### Stack exacto detectado (`package.json:L19-L46`)
- **Framework:** Next.js `16.4.6` (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true` en `next.config.ts:L5-L6`, `src/proxy.ts` en reemplazo de `middleware.ts`).
- **UI y Estilos:** React `19.3.0`, React DOM `19.3.0`, Tailwind CSS `^4.3.3` (`@tailwindcss/postcss` `^4.3.5`, `@tailwindcss/turbopack` `4.3.3`), `lucide-react` `^1.82.0`, `sonner` `^2.0.8`.
- **Base de datos y ORM:** PostgreSQL con Prisma `^7.10.1` (`@prisma/client` `^7.10.1` generando cliente en `src/generated/prisma/client.ts`) y driver pool `@prisma/adapter-pg` `^7.10.1` + `pg` `^8.23.1`.
- **Autenticación y Seguridad:** Sesiones stateless firmadas con HMAC-SHA256 en cookie `prosalud_session` (`src/lib/auth/session.ts`) + revocación por `tokenVersion` en tabla `User` (`src/lib/auth/current-user.ts`) + hashing `scryptSync` (`src/lib/auth/password.ts`) + rate-limit en memoria (`src/lib/auth/login-rate-limit.ts`).
- **Fetching, Validación y Otros:** `fetch` nativo sin librería externa (sin React Query / SWR), validación manual tipada con TypeScript (sin Zod/Valibot), generación de PDFs con `pdf-lib` `^1.17.1` y `@pdf-lib/fontkit` `^1.1.1`, lectura de Excel con `read-excel-file` `^9.3.20`.
- **Cron jobs, Webhooks, Server Actions y `vercel.json`:** **0 Server Actions** (`"use server"` ausente en `src/`), **0 cron jobs**, **0 webhooks**, sin archivo `vercel.json` en la raíz.

#### Inventario de Endpoints y Páginas

- **28 Route Handlers (`src/app/api/**`):**
  1. `src/app/api/auth/login/route.ts` (`POST`)
  2. `src/app/api/auth/logout/route.ts` (`POST`)
  3. `src/app/api/bcv/active/route.ts` (`GET`, `POST`)
  4. `src/app/api/bcv/manual/route.ts` (`POST`)
  5. `src/app/api/categories/route.ts` (`GET`, `POST`)
  6. `src/app/api/categories/[id]/route.ts` (`PATCH`, `DELETE`)
  7. `src/app/api/clients/route.ts` (`GET`, `POST`)
  8. `src/app/api/clients/[id]/route.ts` (`GET`, `PATCH`)
  9. `src/app/api/clients/import/preview/route.ts` (`POST`)
  10. `src/app/api/clients/import/apply/route.ts` (`POST`)
  11. `src/app/api/company/route.ts` (`GET`, `PUT`)
  12. `src/app/api/delivery-notes/route.ts` (`GET`, `POST`)
  13. `src/app/api/delivery-notes/[id]/route.ts` (`GET`)
  14. `src/app/api/delivery-notes/[id]/payments/route.ts` (`GET`, `POST`)
  15. `src/app/api/delivery-notes/[id]/pdf/route.ts` (`GET`)
  16. `src/app/api/delivery-notes/[id]/void/route.ts` (`POST`)
  17. `src/app/api/products/route.ts` (`GET`, `POST`)
  18. `src/app/api/products/[id]/route.ts` (`GET`, `PATCH`, `DELETE`)
  19. `src/app/api/products/import/parse/route.ts` (`POST`)
  20. `src/app/api/products/import/preview/route.ts` (`POST`)
  21. `src/app/api/products/import/apply/route.ts` (`POST`)
  22. `src/app/api/public/doc/[token]/pdf/route.ts` (`GET` público por token HMAC)
  23. `src/app/api/quotes/route.ts` (`GET`, `POST`)
  24. `src/app/api/quotes/[id]/route.ts` (`GET`, `PATCH`, `DELETE`)
  25. `src/app/api/quotes/[id]/convert/route.ts` (`GET`, `POST`)
  26. `src/app/api/quotes/[id]/pdf/route.ts` (`GET`)
  27. `src/app/api/users/route.ts` (`GET`, `POST`)
  28. `src/app/api/users/[id]/route.ts` (`PATCH`, `DELETE`)
- **17 Páginas App Router (`src/app/**/page.tsx`) + Manifest + Proxy:**
  - Privadas SSR: `/`, `/productos`, `/productos/categorias`, `/productos/importar`, `/clientes`, `/clientes/[id]`, `/clientes/importar`, `/cotizaciones`, `/cotizaciones/nueva`, `/cotizaciones/[id]`, `/cotizaciones/[id]/editar`, `/notas`, `/notas/[id]`, `/cobranza`, `/usuarios`.
  - Públicas: `/login`, `/doc/[token]`, `src/app/manifest.ts` (`/manifest.webmanifest`), y guardia en `src/proxy.ts`.

#### Inventario de Tablas / Modelos y Enums en PostgreSQL (`prisma/schema.prisma:L10-L332`)

- **14 Modelos:** `User` (`L27`), `BcvRate` (`L48`), `Category` (`L61`), `Product` (`L73`), `Client` (`L94`), `DocumentSequence` (`L119`), `Quote` (`L125`), `QuoteItem` (`L163`), `DeliveryNote` (`L192`), `DeliveryNoteItem` (`L240`), `Payment` (`L275`), `PaymentMethodEntry` (`L297`), `PaymentAllocation` (`L308`), `CompanySettings` (`L323`).
- **7 Enums:** `UserRole`, `BcvRateSource`, `ProductPriceStatus`, `DiscountType`, `DeliveryNoteStatus`, `PaymentMethodType`, `PaymentMode`.

---

## 2. Mapa de Riesgos de Cuota (Vercel y BD)

Los **5 puntos concretos** de este código que más rápido agotarían el plan gratis de Vercel (Hobby Tier) o el plan gratuito de PostgreSQL:

1. **Prefetching automático de PDFs en cliente (`src/components/pdf/document-pdf-actions.tsx:L107-L109`):**  
   Cada vez que un usuario abre el detalle o modal de cualquier cotización o nota de entrega, `useEffect` invoca automáticamente `prefetchPdfBlob(pdfUrl, cacheKey)`, disparando un `GET /api/.../pdf` en Vercel Serverless (consulta a BD, lectura de `628 KB` de fuentes Poppins TTF + hasta `750 KB` de `logoDataUrl`, ensamblado `pdf-lib`) aunque el usuario nunca descargue ni imprima el PDF.
2. **Pool `max: 10` sin singleton en producción (`src/lib/prisma.ts:L24,L46-L48`):**  
   Cada instancia Serverless de `PrismaPg` puede abrir hasta 10 conexiones hacia PostgreSQL, y `globalForPrisma.prisma` solo se guarda cuando `NODE_ENV !== "production"`. Picos concurrentes de navegación o prefetching saturan el límite de conexiones de un PostgreSQL gratuito.
3. **Consultas `findMany` sin límites y agregación en memoria (`src/lib/dashboard/queries.ts:L420-L525` y `src/lib/payments/queries.ts:L143-L157`):**  
   El Dashboard descarga en memoria **todas** las notas de entrega + ítems y pagos + métodos del rango (y hasta 6 meses de histórico + toda la cartera abierta), y Cobranza descarga todos los ítems pendientes de toda la BD para sumarlos en Node.js. Esto multiplica Fast Data Transfer, consumo de RAM/CPU Serverless y cómputo en PostgreSQL a medida que crece la data.
4. **Doble chequeo BCV + `router.refresh()` + SSR sin `'use cache'` (`next.config.ts:L5-L6`, `src/components/layout/app-shell.tsx:L121-L192`, `src/lib/bcv/providers.ts:L21,L112`):**  
   Con `partialPrefetching: true` y sin bloques `'use cache'`, toda visita/prefetch a páginas del menú ejecuta `getCurrentUser()` + `getBcvIndicatorData()` + `ensureFreshBcvRate()` (hasta 16 s si ambas fuentes BCV externas demoran) y `AppShell` vuelve a llamar a `GET /api/bcv/active` + `router.refresh()` cuando la tasa está desactualizada, duplicando Function Invocations y acercándose al límite de 10 s.
5. **`logoDataUrl` en Base64 dentro de PostgreSQL + `BcvRate` append-only (`prisma/schema.prisma:L48,L329` y `src/lib/company/validation.ts:L13`):**  
   Almacenar imágenes de hasta `750 KB` en la columna `TEXT` de `CompanySettings` y transferirlas en cada generación de PDF o vista `/doc/[token]`, sumado a `BcvRate` append-only y `purgeExpiredQuotes` lanzando `DELETE` en peticiones `GET`, infla el tráfico y el consumo de almacenamiento/operaciones de escritura en la BD gratuita.

---

## 3. Hallazgos Detallados

### 🔴 CRÍTICOS

#### C-1 — Contrato roto al confirmar variación >35% de tasa BCV manual en `AppShell`
- **Archivo y línea:** `src/components/layout/app-shell.tsx:L235-L263` (y `src/lib/bcv/validation.ts:L127`, `src/app/api/bcv/manual/route.ts:L44`)
- **Problema detectado:** El modal de tasa manual dentro de `AppShell` envía en el JSON `{ value: trimmed, confirmVariation }` (`app-shell.tsx:L239-L240`), mientras que `validateManualBcvInput` valida `body.confirmLargeVariation === true` (`validation.ts:L127`). Además, tras guardar exitosamente, el cliente intenta leer `data?.indicator` (`app-shell.tsx:L244,L261`), pero `POST /api/bcv/manual` devuelve `{ rate: result.rate }` (`route.ts:L44`).
- **Impacto en producción:** Es imposible confirmar una tasa manual cuando la variación supera el 35%: la barra superior entra en bucle devolviendo HTTP `409`. Cuando guarda una tasa normal (`<=35%`), el indicador en pantalla queda desactualizado hasta recargar manualmente.
- **Solución propuesta:** Cambiar la clave enviada en `app-shell.tsx:L240` a `confirmLargeVariation: confirmVariation`, y actualizar el estado del indicador usando `router.refresh()` o devolviendo `indicator` desde `POST /api/bcv/manual`.

#### C-2 — Modal de Nota de Entrega desde Ficha de Cliente/Cobranza bloquea el registro de pagos y omite validación de permiso
- **Archivo y línea:** `src/components/clients/client-detail-modal.tsx:L161-L166`, `src/components/clients/client-detail-view.tsx:L558-L563`, `src/components/receivables/receivables-client.tsx:L521-L525` y `src/app/clientes/[id]/page.tsx:L57-L62` (en relación con `src/components/delivery-notes/delivery-note-detail-modal.tsx:L270-L273` y `src/components/delivery-notes/register-payment-modal.tsx:L202-L210,L222-L224`)
- **Problema detectado:** Tanto `ClientDetailModal` como `ClientDetailView` renderizan `<DeliveryNoteDetailModal>` pasando `canCreatePayment` fijo en `true` (sin verificar el permiso `"payments:create"`) y **sin pasar `bcvIndicator`**. Asimismo, `ReceivablesClient` y `src/app/clientes/[id]/page.tsx` pasan `bcvRate` pero no `bcvIndicator` ni `canCreatePayment`. Como `DeliveryNoteDetailModal` reenvía `bcvIndicator` a `RegisterPaymentModal` y este calcula `rateScaled` únicamente a partir de `bcvIndicator?.hasRate && bcvIndicator.value`, `rateScaled` siempre es `null`.
- **Impacto en producción:** Todo cobro que el usuario intente registrar abriendo una nota desde el módulo de Clientes (`/clientes`, `/clientes/[id]`) o al pasar de Cobranza a Ficha de Cliente queda bloqueado con el error `"No hay tasa BCV registrada para calcular el cobro."`. Además, usuarios sin permiso `"payments:create"` ven habilitado el botón de registrar pago en la interfaz.
- **Solución propuesta:** Propagar `bcvIndicator` y `canCreatePayment={hasPermission(user.role, "payments:create")}` desde las páginas SSR (`/clientes`, `/clientes/[id]`, `/cobranza`) hacia `ClientDetailView`, `ClientDetailModal` y `DeliveryNoteDetailModal`.

#### C-3 — Pool `max: 10` por instancia Serverless y singleton de Prisma desactivado en producción
- **Archivo y línea:** `src/lib/prisma.ts:L22-L29,L44-L48`
- **Problema detectado:** `PrismaPg` se inicializa con `max: 10` conexiones (`L24`) y el cacheo en `globalForPrisma.prisma` está envuelto en `if (process.env.NODE_ENV !== "production")` (`L46-L48`).
- **Impacto en producción:** En producción sobre Vercel Serverless, múltiples invocaciones concurrentes o reevaluaciones de módulo pueden abrir pools de hasta 10 conexiones cada una, agotando rápidamente el límite de conexiones concurrentes de PostgreSQL (especialmente en tiers gratuitos de Neon/Supabase/Vercel Postgres) y causando caídas HTTP `500`.
- **Solución propuesta:** Reducir el pool por lambda en serverless (ej. `max: 1` o `2` si se usa pooler externo como PgBouncer/Transaction Pooler, o `max: 3` si es directo), activar `globalForPrisma.prisma = prisma` también en producción para reutilizar conexiones dentro de un mismo isolate caliente y ajustar `idleTimeoutMillis` acorde al entorno serverless.

#### C-4 — Operaciones y consultas externas que exceden el límite de ejecución de 10 s de Vercel Hobby
- **Archivo y línea:** `src/lib/bcv/providers.ts:L21,L112` y `src/lib/catalog/import-service.ts:L210`
- **Problema detectado:** `FETCH_TIMEOUT_MS = 8_000` (`providers.ts:L21`) y `fetchBcvRateWithFallback` consulta el proveedor principal y el respaldo de forma secuencial (`8 s + 8 s = 16 s` potenciales en `ensureFreshBcvRate`, llamado en SSR y en `/api/bcv/active`). Por otro lado, `applyProductImport` configura `{ timeout: 30_000 }` en la transacción Prisma (`import-service.ts:L210`).
- **Impacto en producción:** En el plan Hobby de Vercel el límite por defecto de una Serverless Function es de **10 segundos**. Si `ve.dolarapi.com` tarda >8 s y salta el fallback, todas las páginas SSR se colgarán y Vercel devolverá `504 FUNCTION_INVOCATION_TIMEOUT`. De igual forma, importaciones de Excel cercanas al límite de filas superarán los 10 s aunque la BD permita 30 s.
- **Solución propuesta:** Bajar `FETCH_TIMEOUT_MS` a `3_000`–`3_500` ms (máximo ~7 s combinados) o paralelizar con prioridad/race controlado, y en importaciones de catálogo procesar en lotes paginados o chunked requests desde el cliente si superan las 1,000 filas (y configurar `maxDuration` explícito donde la plataforma lo soporte).

#### C-5 — Enlaces de clientes en el Dashboard apuntan a un query param inexistente (`?clientId=...`)
- **Archivo y línea:** `src/components/dashboard/collection-alerts-card.tsx:L112-L114` y `src/components/dashboard/rankings-section.tsx:L105-L107` (en relación con `src/app/clientes/page.tsx:L37-L49`)
- **Problema detectado:** Ambos componentes construyen enlaces a `/clientes?clientId=${encodeURIComponent(id)}`. Sin embargo, `src/app/clientes/page.tsx` únicamente pasa `searchParams` a `listClientsPaginated` (que solo filtra por `search` y página), ignorando `clientId`. La ruta real de ficha individual es `/clientes/${id}`.
- **Impacto en producción:** Al hacer clic en un cliente desde las alertas urgentes de cobranza o desde el ranking Top Clientes en el Panel principal, el usuario termina en la lista general de clientes sin ver la ficha ni las deudas de ese cliente.
- **Solución propuesta:** Apuntar ambos `Link` directamente a `/clientes/${encodeURIComponent(id)}` (o manejar `clientId` en `ClientsPageClient` si se desea abrir el modal sobre el listado).

#### C-6 — Consultas a BD y sincronización BCV externa se ejecutan en paralelo ANTES de verificar sesión y permisos en páginas SSR
- **Archivo y línea:** `src/app/clientes/[id]/page.tsx:L21-L27` (y `Promise.all([checkPagePermission(...), getBcvIndicatorData()])` en `src/app/page.tsx:L20-L25`, `src/app/productos/page.tsx:L16-L19`, `src/app/productos/categorias/page.tsx:L22-L25`, `src/app/clientes/page.tsx:L16-L19`, `src/app/clientes/importar/page.tsx:L12-L15`, `src/app/cotizaciones/page.tsx:L16-L19`, `src/app/cotizaciones/nueva/page.tsx:L21-L26`, `src/app/cotizaciones/[id]/page.tsx:L21-L24`, `src/app/cotizaciones/[id]/editar/page.tsx:L21-L24`, `src/app/notas/page.tsx:L17-L20`, `src/app/notas/[id]/page.tsx:L21-L24`, `src/app/cobranza/page.tsx:L18-L21`, `src/app/usuarios/page.tsx:L14-L17`)
- **Problema detectado:** Todas las páginas protegidas lanzan `getBcvIndicatorData()` (que llama a `ensureFreshBcvRate()`, capaz de disparar `fetch` externos y escrituras en `BcvRate`) dentro del mismo `Promise.all` que `checkPagePermission(...)`. En `src/app/clientes/[id]/page.tsx:L21-L27` el problema es aún mayor porque además ejecuta `getClientById(id)` y `getClientAccountSummary(id)` antes de saber si el usuario está autenticado o tiene permiso `clients:read`.
- **Impacto en producción:** Cualquier solicitud con cookie inválida/expirada o de un usuario `TRABAJADOR` sin permiso consulta datos sensibles del cliente en PostgreSQL y dispara sincronizaciones externas BCV antes de que `checkPagePermission` redirija o muestre `<AccessDenied />`.
- **Solución propuesta:** Esperar `await checkPagePermission(...)` primero en secuencia antes de consultar `getBcvIndicatorData()`, `getClientById`, `getClientAccountSummary` o cualquier otro dato de dominio.

---

### 🟠 ALTOS

#### A-1 — Over-fetching severo en el Dashboard: descarga filas completas de 4 consultas sin límite para agregar en JS
- **Archivo y línea:** `src/lib/dashboard/queries.ts:L420-L525`
- **Problema detectado:** `getDashboardStats` ejecuta simultáneamente 4 `findMany` sin `take`: todas las `DeliveryNote` + `DeliveryNoteItem` del periodo (`L420-L441`), todos los `Payment` + `PaymentMethodEntry` del periodo (`L442-L456`), los periodos previos (`L462-L475`), la serie de 6 meses (`L481-L500`) y todas las notas abiertas (`L501-L525`) para luego calcular sumas, rankings, desglose de métodos y gráfica mensual en JavaScript.
- **Impacto en producción:** A medida que crezcan las ventas y pagos, el volumen de filas enviadas desde PostgreSQL a la función Serverless aumentará linealmente en cada visita al Dashboard (`/`), disparando Fast Data Transfer, uso de memoria y tiempo de ejecución hasta acercarse al timeout de 10 s.
- **Solución propuesta:** Reemplazar los cálculos de KPIs totales, métodos de pago, serie mensual y rankings por agregaciones SQL (`prisma.$queryRaw` con `SUM`, `DATE_TRUNC`, `GROUP BY`, `ORDER BY ... LIMIT 5`) y acotar con `take` las alertas urgentes de cobranza.

#### A-2 — Over-fetching total de ítems abiertos y relación `payments` cargada pero sin usar en Cobranza
- **Archivo y línea:** `src/lib/payments/queries.ts:L139-L163` y `src/lib/payments/queries.ts:L499-L535`
- **Problema detectado:** `getOpenReceivablesDivisasTotals` (`L143-L157`) trae **todos** los `DeliveryNoteItem` pendientes de toda la base de datos sin límite ni paginación solo para sumar el saldo en divisas en JS. Adicionalmente, `listClientReceivables` (`L511-L516`) hace `include: { payments: { select: { totalCashUsd: true, totalBs: true } } }` sobre las notas abiertas de la página actual, pero nunca utiliza `row.payments` en la construcción de los grupos ni de las notas (`L520-L571`).
- **Impacto en producción:** Consumo innecesario de ancho de banda y cómputo en PostgreSQL en cada visita/filtro de `/cobranza`, creciendo de forma lineal con las cuentas por cobrar históricas.
- **Solución propuesta:** Calcular el total y el vencido en divisas mediante una sola query agregada SQL en PostgreSQL y eliminar el bloque muerto `payments: { select: ... }` de `listClientReceivables`.

#### A-3 — Consultas N+1 al aplicar pagos en transacción y escrituras `DELETE` dentro de endpoints `GET`
- **Archivo y línea:** `src/lib/payments/service.ts:L321-L330` y `src/lib/quotes/queries.ts:L97-L117,L265-L269`
- **Problema detectado:**
  1. `applyValidatedPaymentInTx` (`payments/service.ts:L321-L330`) ejecuta `Promise.all(calc.lineApplications.map((app) => tx.deliveryNoteItem.update(...)))`, lanzando una sentencia `UPDATE` separada por cada ítem abonado dentro de la transacción.
  2. `purgeExpiredQuotes` (`quotes/queries.ts:L97-L117`) ejecuta `DELETE FROM "Quote"` en cada llamada `GET` de listado, detalle y conversión.
  3. `listQuotes` (`quotes/queries.ts:L265-L269`) consulta `prisma.user.findMany({ where: { isActive: true } })` en cada petición paginada de cotizaciones aunque `QuotesList` no consume `creators`.
- **Impacto en producción:** Pagos sobre notas con muchos ítems multiplican los round-trips de red dentro de la transacción extendiendo el bloqueo de filas; las lecturas `GET` ejecutan operaciones `DELETE` en PostgreSQL en cada carga o prefetch; y se consulta la tabla `User` innecesariamente en cada filtro de cotizaciones.
- **Solución propuesta:** Consolidar la actualización de `DeliveryNoteItem` en un único `UPDATE ... FROM (VALUES ...)` dentro de la transacción (similar al patrón ya usado en `catalog/import-service.ts`), mover la purga de cotizaciones vencidas a un flujo programado o con throttling temporal (ej. una vez al día/hora), y eliminar la consulta de `creators` si el listado no la filtra ni renderiza.

#### A-4 — Ausencia de `try/catch` en Route Handlers, logout silenciando error con HTTP `200` y `GET` devolviendo `200` en nota inexistente
- **Archivo y línea:** `src/app/api/auth/logout/route.ts:L7-L23`, `src/app/api/delivery-notes/[id]/payments/route.ts:L14-L23`, `src/app/api/bcv/active/route.ts:L46-L53`, `src/app/api/quotes/route.ts:L10-L55`, `src/app/api/delivery-notes/route.ts:L13-L68` (patrón repetido en casi toda `src/app/api/**`)
- **Problema detectado:**
  1. `POST /api/auth/logout` (`L16-L22`) atrapa cualquier fallo de BD al incrementar `tokenVersion` en `catch`, solo lo imprime en consola y responde HTTP `200 { ok: true }` igualmente.
  2. `GET /api/delivery-notes/[id]/payments` (`L20-L22`) no verifica si el `deliveryNote` existe, devolviendo `200 { payments: [] }` para IDs inexistentes.
  3. La gran mayoría de endpoints (`quotes`, `delivery-notes`, `clients`, `products`, `categories`, `users`, `company`, `bcv/manual`, `public/doc/[token]/pdf`) carecen de `try/catch` en la capa HTTP ante errores transitorios de PostgreSQL.
- **Impacto en producción:** Un error de BD en logout deja tokens antiguos válidos hasta 7 días en otros dispositivos mientras reporta éxito; los clientes API reciben trazas HTML/500 no estructuradas si falla la conexión; y consultas a notas inexistentes devuelven respuestas ambiguas.
- **Solución propuesta:** Envolver los handlers en un helper HTTP centralizado con `try/catch` que devuelva JSON `500`/`503` uniforme sin filtrar detalles internos, verificar existencia en `GET .../payments` (devolver `404`), y diferenciar fallos de revocación en logout si procede o reintentar.

#### A-5 — Lectura de tasa y preview fuera de transacción al convertir cotización + ausencia de idempotencia en creación de documentos
- **Archivo y línea:** `src/lib/delivery-notes/service.ts:L396-L407,L439-L449` y `src/app/api/quotes/route.ts:L45`, `src/app/api/delivery-notes/route.ts:L58`
- **Problema detectado:** `convertQuoteToDeliveryNote` ejecuta `getQuoteConversionPreview(quoteId)` (donde corre `purgeExpiredQuotes`, lee la cotización y lee la tasa BCV activa) y `prisma.client.findUnique` **fuera** del `$transaction` posterior. Además, ni `POST /api/quotes` ni `POST /api/delivery-notes` aceptan clave de idempotencia ni restricción de envío duplicado en servidor.
- **Impacto en producción:** Si la tasa BCV cambia entre el preview inicial y la apertura del `$transaction`, o si la conexión móvil reintenta un `POST` tras un corte breve o doble toque rápido, se pueden crear cotizaciones o notas correlativas duplicadas o convertir con información precalculada previa al bloqueo `FOR UPDATE`.
- **Solución propuesta:** Revalidar tasa BCV y existencia/estado del cliente dentro del `$transaction` de conversión, y soportar un encabezado/campo `Idempotency-Key` (o token único de borrador por formulario) para deduplicar envíos repetidos de creación y pagos.

#### A-6 — Almacenamiento de logo Base64 en PostgreSQL, falta de validación de tamaño post-conversión WEBP y fallo silencioso WEBP en PDF
- **Archivo y línea:** `prisma/schema.prisma:L329`, `src/lib/company/validation.ts:L13,L53-L54`, `src/components/company/company-settings-modal.tsx:L108-L127`, `src/lib/pdf/assets.ts:L74-L87`
- **Problema detectado:**
  1. `CompanySettings.logoDataUrl` guarda imágenes de hasta `750_000` caracteres (`~750 KB`) en una columna `@db.Text`.
  2. El modal convierte `.webp` a `.png` vía `<canvas>.toDataURL("image/png")` (`company-settings-modal.tsx:L120`) **sin verificar** si el PNG resultante excede `COMPANY_LOGO_MAX_DATA_URL_LEN` (`750_000`), lo que provoca un rechazo 400 al guardar aunque pasó el filtro inicial.
  3. El validador backend (`validation.ts:L54`) acepta `data:image/webp;base64,...`, pero `embedCompanyLogo` (`assets.ts:L74`) solo admite `png|jpeg|jpg` y descarta silenciosamente un `.webp` guardado vía API haciendo fallback al logo predeterminado.
- **Impacto en producción:** Cada llamada a `getCompanySettings()` (PDF de cotizaciones, PDF de notas y vista pública `/doc/[token]`) arrastra hasta `750 KB` desde PostgreSQL y consume almacenamiento/ancho de banda innecesario; además, un logo `.webp` enviado por API no aparece en los PDFs.
- **Solución propuesta:** Rechazar `webp` en `VALID_LOGO_DATA_URL_RE` o convertirlo en backend, validar la longitud tras `canvas.toDataURL` en el modal, e idealmente migrar el almacenamiento del logo a Object Storage (Vercel Blob / S3) con caché en lugar de guardarlo en `CompanySettings`.

#### A-7 — Rate limiting de login en memoria e IP falsificable por cabeceras HTTP
- **Archivo y línea:** `src/lib/auth/login-rate-limit.ts:L11,L45-L54`
- **Problema detectado:** El almacenamiento `buckets` es un `Map` en memoria local del proceso y `extractClientIp` toma directamente el primer IP de `x-forwarded-for` o `x-real-ip` enviado en los headers.
- **Impacto en producción:** En Vercel Serverless cada invocación fría o lambda paralela tiene memoria independiente, por lo que un atacante puede evadir el límite fácilmente entre instancias o falsificando la cabecera `x-forwarded-for` si no se toma la IP confiable provista por la plataforma.
- **Solución propuesta:** Persistir intentos fallidos en PostgreSQL (por `email` normalizado y hash de IP confiable / `request.ip` o Upstash Redis) o bloquear temporalmente por cuenta tras N fallos consecutivos en BD.

#### A-8 — Prefetch automático de PDFs al abrir modales y doble sincronización BCV en `AppShell`
- **Archivo y línea:** `src/components/pdf/document-pdf-actions.tsx:L107-L109` y `src/components/layout/app-shell.tsx:L121-L192`
- **Problema detectado:** `DocumentPdfActions` lanza `prefetchPdfBlob(pdfUrl, cacheKey)` en `useEffect` al montar cualquier modal/detalle de cotización o nota, ejecutando el generador PDF completo en backend aunque el usuario nunca vaya a descargar o imprimir el documento. Además, `AppShell` vuelve a llamar a `GET /api/bcv/active` en el cliente cuando `indicatorNeedsSync` es verdadero (justo después de que el servidor ya intentó sincronizar en el SSR) y dispara `router.refresh()` si detecta cambio.
- **Impacto en producción:** Multiplica drásticamente las invocaciones Serverless y el consumo de memoria/CPU/ancho de banda en Vercel Hobby (fuentes TTF de `628 KB` + logo + BD por cada vista de detalle abierta), además de re-ejecutar renders SSR con `router.refresh()`.
- **Solución propuesta:** Eliminar el `prefetchPdfBlob` automático en montaje y disparar la descarga/generación bajo demanda (al pulsar Ver PDF / Descargar / Imprimir, o al hacer hover breve si se desea), y evitar la llamada inmediata a `GET /api/bcv/active` en `AppShell` cuando el SSR ya ejecutó `ensureFreshBcvRate()` en esa misma carga.

---

### 🟡 MEDIOS

#### M-1 — `cacheComponents: true` y `partialPrefetching: true` activos sin ningún `'use cache'` en el proyecto
- **Archivo y línea:** `next.config.ts:L5-L6` (junto con `src/lib/auth/current-user.ts`, `src/lib/company/service.ts` y ausencia total de `"use cache"` en `src/`)
- **Problema detectado:** Se habilitan `cacheComponents` y `partialPrefetching` en Next.js 16, pero toda página privada invoca `connection()` y ninguna lectura compartida/pública (como `getCompanySettings` en `/doc/[token]`, catálogos estables o categorías activas) usa `"use cache"` ni `cacheTag`/`revalidateTag`.
- **Impacto en producción:** `partialPrefetching` dispara prefetches de `<Link>` en viewport/hover que golpean invocaciones dinámicas completas contra PostgreSQL en cada navegación.
- **Solución propuesta:** Aplicar `"use cache"` + `cacheTag` en `getCompanySettings` (invalidando con `revalidateTag` en `updateCompanySettings`) y datos públicos semi-estáticos, o desactivar `partialPrefetching` si no se desea tráfico especulativo en Hobby Tier.

#### M-2 — `proxy.ts` intercepta `/manifest.webmanifest` y lo redirige a `/login`
- **Archivo y línea:** `src/proxy.ts:L58-L62` y `src/app/manifest.ts:L1-L31`
- **Problema detectado:** La expresión regular de `config.matcher` y `isPublicAsset` en `src/proxy.ts` excluye `.png|jpg|jpeg|svg|webp|ico|css|js|woff2?`, pero no incluye `manifest.webmanifest` ni rutas de metadatos PWA.
- **Impacto en producción:** Cuando el navegador solicita `/manifest.webmanifest` sin sesión (por ejemplo en `/login` o `/doc/[token]`), `proxy` responde `307 Redirect` hacia `/login`, generando Edge Requests innecesarias y rompiendo la carga del manifiesto PWA antes de autenticarse.
- **Solución propuesta:** Agregar `manifest\\.webmanifest` (y `sw\\.js` explícito) tanto a `isPublicAsset` como al negative lookahead de `config.matcher` en `src/proxy.ts`.

#### M-3 — Índices faltantes en PostgreSQL para filtros frecuentes de importación, Cobranza, Dashboard y usuarios
- **Archivo y línea:** `prisma/schema.prisma:L27-L46,L73-L92,L240-L262,L275-L295`
- **Problema detectado:**
  - `Product` (`L88-L91`): `loadExistingProductsSnapshot` (`src/lib/catalog/import-service.ts:L37`) consulta `normalizedDescription: { in: [...] }` sin `categoryId`, pero el único índice que contiene `normalizedDescription` es `@@unique([categoryId, normalizedDescription])` (con `categoryId` primero).
  - `DeliveryNoteItem` (`L260-L261`): `getOpenReceivablesDivisasTotals` (`src/lib/payments/queries.ts:L145`) filtra por `pendingRefBalance > 0` sin índice en `pendingRefBalance`.
  - `Payment` (`L293-L294`): `getDashboardStats` (`src/lib/dashboard/queries.ts:L444,L471,L493`) filtra globalmente por rango de `paidAt`, pero solo existe índice compuesto `(deliveryNoteId, paidAt)`.
  - `User` (`L44-L45`): falta índice en `isActive` y `createdAt` usados por filtros/ordenamientos administrativos.
- **Impacto en producción:** Full table scans / index scans ineficientes en PostgreSQL conforme crecen catálogo, pagos y notas de entrega, aumentando el tiempo de consulta y las horas de cómputo de BD.
- **Solución propuesta:** Añadir `@@index([normalizedDescription])` en `Product`, `@@index([pendingRefBalance])` en `DeliveryNoteItem`, `@@index([paidAt])` en `Payment`, y `@@index([isActive])` / `@@index([createdAt])` en `User`.

#### M-4 — Tabla `BcvRate` append-only sin política de retención ni atomicidad en `setManualBcvRate`
- **Archivo y línea:** `prisma/schema.prisma:L48-L59` y `src/lib/bcv/service.ts:L218,L400-L422`
- **Problema detectado:** `BcvRate` nunca purga ni archiva registros históricos antiguos. Además, `syncAutomaticBcvRate` (`L218`) compara igualdad usando `Number(...)` entre la tasa almacenada y la nueva y, ante fallos/oscilaciones entre API primaria y respaldo dentro de la misma fecha valor, inserta múltiples filas redundantes. Por su parte, `setManualBcvRate` (`L400-L422`) lee `latestOverall` fuera de transacción antes de hacer `create`.
- **Impacto en producción:** Crecimiento indefinido de filas redundantes si los proveedores externos devuelven decimales levemente distintos durante el día y posible carrera si dos administradores registran una tasa manual simultáneamente.
- **Solución propuesta:** Comparar valores normalizados exactos por cadena o `Decimal`, encapsular `setManualBcvRate` en `$transaction` y definir una retención periódica (ej. conservar tasa de cierre diario tras 90 días).

#### M-5 — Uso de `next/image` en el logotipo estático `/logo.png` sin `unoptimized`
- **Archivo y línea:** `src/components/layout/app-shell.tsx:L316,L424,L573`, `src/components/company/company-settings-modal.tsx:L184` y `src/app/login/page.tsx:L22`
- **Problema detectado:** El asset local estático `/logo.png` (`89 KB` en `public/logo.png`) se renderiza en la barra lateral, cabecera móvil, barra de empresa y login mediante `<Image>` sin prop `unoptimized` (en `company-settings-modal.tsx:L184` también puede recibir un data URL o `/logo.png`).
- **Impacto en producción:** Genera peticiones a `/_next/image` que consumen innecesariamente el límite mensual de **Image Optimization** (Transformations / Cache Writes) del plan Hobby de Vercel para un único logo estático pequeño.
- **Solución propuesta:** Añadir `unoptimized` en las etiquetas `<Image src="/logo.png" ... />` (ya optimizado como asset estático pequeño) o configurar tamaños estáticos mínimos.

#### M-6 — Llamadas `await res.json()` sin `.catch(() => null)` en modales/importador del catálogo
- **Archivo y línea:** `src/components/catalog/product-form-modal.tsx:L90`, `src/components/catalog/categories-manager.tsx:L275,L315` y `src/components/catalog/product-import-client.tsx:L169,L227`
- **Problema detectado:** A diferencia de los demás componentes del proyecto que usan `await res.json().catch(() => null)`, estas cinco llamadas parsean JSON directamente sin capturar errores de sintaxis.
- **Impacto en producción:** Si Vercel o un proxy intermedio responde HTML/texto plano en un `502`/`504` (timeout o error de plataforma), `await res.json()` lanza `SyntaxError` no controlado en lugar de mostrar el fallback controlado al usuario.
- **Solución propuesta:** Agregar `.catch(() => null)` y manejar la respuesta nula en los 5 puntos, igual que en el resto de la aplicación.

#### M-7 — `useEffect` con objeto `draft` inestable en dependencias de `QuoteBuilder` y `DeliveryNoteBuilder`
- **Archivo y línea:** `src/components/quotes/quote-builder.tsx:L101,L144` y `src/components/delivery-notes/delivery-note-builder.tsx:L59,L92`
- **Problema detectado:** `useOrderLinesDraft` retorna un objeto literal nuevo en cada render y ambos builders lo pasan en el arreglo de dependencias `[draft, ...]` del `useEffect` encargado de restaurar borradores desde `localStorage` (dependiendo de `restoredRef.current` para frenar el trabajo).
- **Impacto en producción:** El efecto se programa y ejecuta su comprobación inicial en absolutamente cada pulsación de tecla o cambio de estado del formulario, degradando la higiene de React y dificultando la comprobación estática de dependencias.
- **Solución propuesta:** Extraer funciones estables con `useCallback` o desestructurar `setLines`, `setGlobalDiscountType`, `setGlobalDiscountValue` desde `draft` y pasarlas explícitamente en las dependencias.

---

### 🟢 MEJORAS

#### B-1 — `setState` síncrono durante la fase de render en `Modal`
- **Archivo y línea:** `src/components/ui/modal.tsx:L43`
- **Problema detectado:** `useDialogPresence` ejecuta `if (open && !isPresent) setIsPresent(true);` directamente en el cuerpo del render.
- **Impacto en producción:** Aunque React lo re-renderiza de inmediato, dispara advertencias de ESLint/React 19 (`react-hooks/set-state-in-render`) y fuerza un doble pase de render al abrir cualquier modal.
- **Solución propuesta:** Derivar la visibilidad combinando `open || isPresent` o sincronizar mediante efecto/transición controlada sin mutar estado dentro del render.

#### B-2 — Service Worker (`public/sw.js`) con listener `fetch` vacío
- **Archivo y línea:** `public/sw.js:L10-L12` y `src/app/layout.tsx:L44`
- **Problema detectado:** Todas las páginas registran `/sw.js`, cuyo evento `fetch` está registrado pero completamente vacío sin `event.respondWith(...)`.
- **Impacto en producción:** Añade latencia mínima de despertar del Service Worker en cada navegación y alerta en Chrome DevTools (*no-op fetch handler*). Si el objetivo es solo habilitar instalación PWA sin caché offline, los navegadores modernos ya no requieren o penalizan `fetch` vacíos.
- **Solución propuesta:** Eliminar el listener `fetch` vacío en `public/sw.js` (dejando `install`/`activate` o sirviendo únicamente caché de assets estáticos inmutables si se desea soporte offline básico).

#### B-3 — Verificación de contraseña síncrona (`scryptSync`) en evento HTTP de login
- **Archivo y línea:** `src/lib/auth/password.ts:L18,L32`
- **Problema detectado:** `hashPassword` y `verifyPassword` utilizan `scryptSync` de `node:crypto` en el hilo principal de Node.js.
- **Impacto en producción:** Bloquea brevemente el event loop de la instancia Serverless durante cada login o creación de usuario; bajo múltiples logins concurrentes en un mismo isolate degrada la respuesta de otras peticiones simultáneas en vuelo.
- **Solución propuesta:** Migrar a `scrypt` asíncrono envuelto en `Promise` (`promisify(scrypt)`).

#### B-4 — Código muerto / no referenciado y ausencia de endpoint/UI para desactivar clientes
- **Archivo y línea:** `src/components/bcv/bcv-rates-list.tsx:L116`, `src/lib/catalog/queries.ts:L131`, `src/lib/payments/queries.ts:L172` y `src/app/api/clients/[id]/route.ts:L32-L131`
- **Problema detectado:** Existen componentes y consultas declarados sin ningún punto de importación en rutas o componentes (`BcvRatesList`, `listProductCategoryGroups`, `listReceivables`). Asimismo, aunque `Client` tiene el campo `isActive` en Prisma y en filtros de búsqueda, `PATCH /api/clients/[id]` y la ficha del cliente no ofrecen acción para desactivar o reactivar un cliente.
- **Impacto en producción:** Mantenimiento confuso de código sin uso y falta de capacidad operativa para ocultar clientes inactivos sin perder historial.
- **Solución propuesta:** Eliminar las funciones/componentes muertos si ya fueron reemplazados (por ejemplo `listReceivables` frente a `listClientReceivables`) y añadir soporte controlado de `isActive` en `PATCH /api/clients/[id]` si negocio lo requiere.

#### B-5 — Limpieza de `setTimeout` y retención en caché de Blobs PDF en cliente
- **Archivo y línea:** `src/lib/pdf/client-download.ts:L10-L44,L62`
- **Problema detectado:** `triggerPdfBlobDownload` crea un `setTimeout(..., 30_000)` para `URL.revokeObjectURL` que no queda rastreado para limpieza, y `pdfBlobCache` almacena hasta 20 `Promise<Blob>` indefinidamente por sesión de pestaña.
- **Impacto en producción:** Consumo acumulativo de memoria en dispositivos móviles de gama baja tras abrir o descargar decenas de PDFs en una misma sesión larga.
- **Solución propuesta:** Reducir `MAX_PDF_CACHE_ENTRIES` (ej. a 5) o aplicar un TTL corto de invalidación en memoria (`1–2` minutos).

---

## 4. Plan de Corrección por Fases

### Lote 1: Críticos (Desbloqueo funcional, seguridad SSR y estabilidad de contratos)
1. **Corregir contrato BCV manual (`C-1`):** Ajustar `confirmLargeVariation` y la actualización del indicador en `src/components/layout/app-shell.tsx` / `src/app/api/bcv/manual/route.ts`.
2. **Propagar `bcvIndicator` y `canCreatePayment` (`C-2`):** Pasar `bcvIndicator` y validar permiso `"payments:create"` desde `/clientes`, `/clientes/[id]` y `/cobranza` hacia `ClientDetailView`, `ClientDetailModal` y `DeliveryNoteDetailModal`.
3. **Arreglar enlaces de clientes en Dashboard (`C-5`):** Actualizar `collection-alerts-card.tsx` y `rankings-section.tsx` para enlazar a `/clientes/[id]`.
4. **Ordenar autorización SSR antes de leer datos o sincronizar BCV (`C-6`):** Ejecutar `await checkPagePermission(...)` antes de `getBcvIndicatorData()`, `getClientById()` y `getClientAccountSummary()` en todas las páginas `src/app/**/page.tsx`.
5. **Ajustar timeouts externos e importación (`C-4`):** Reducir `FETCH_TIMEOUT_MS` en `src/lib/bcv/providers.ts` a ~`3_000` ms y revisar el manejo por lotes de importaciones grandes para no exceder 10 s en Vercel Hobby.
6. **Endurecer endpoints, transacciones e idempotencia (`A-4`, `A-5`, `A-7`):** Añadir `try/catch` HTTP centralizado, validar nota existente en `GET .../payments`, corregir `logout` ante fallo de BD, mover la revalidación de tasa/cliente dentro de `$transaction` en conversión de cotizaciones, añadir `Idempotency-Key` en creaciones/pagos y respaldar rate-limiting de login fuera de memoria volátil.

### Lote 2: Base de Datos (Pool, Rendimiento, Índices y Storage Bloat)
1. **Corregir singleton y tamaño de pool Prisma (`C-3`):** Mantener `globalForPrisma.prisma` activo en producción y reducir `max` del pool en `src/lib/prisma.ts` acorde a entorno serverless.
2. **Eliminar over-fetching en Dashboard y Cobranza (`A-1`, `A-2`):** Migrar agregaciones de `getDashboardStats` y `getOpenReceivablesDivisasTotals` a consultas SQL agregadas (`SUM`, `GROUP BY`, `DATE_TRUNC`, `LIMIT`) y retirar `include: { payments }` sin uso en `listClientReceivables`.
3. **Eliminar N+1 y `DELETE` en `GET` (`A-3`):** Consolidar la actualización de `DeliveryNoteItem` en `applyValidatedPaymentInTx` en una sola sentencia batch (`UPDATE ... FROM VALUES`), mover `purgeExpiredQuotes` fuera de las consultas `GET` frecuentes y retirar `user.findMany` sin usar en `listQuotes`.
4. **Agregar índices faltantes y controlar crecimiento (`M-3`, `M-4`):** Añadir índices en `Product.normalizedDescription`, `DeliveryNoteItem.pendingRefBalance`, `Payment.paidAt`, `User.isActive`/`createdAt`, hacer transaccional `setManualBcvRate` y definir política de limpieza/retención en `BcvRate`.
5. **Corregir manejo de logo Base64/WEBP (`A-6`):** Validar tamaño tras conversión en canvas, alinear formatos aceptados entre `validation.ts` y `pdf/assets.ts` y planificar migración de `logoDataUrl` a Object Storage.

### Lote 3: Vercel / Frontend y Mejoras de Calidad
1. **Ahorro de cuota en Vercel Hobby (`A-8`, `M-1`, `M-2`, `M-5`):** Retirar `prefetchPdfBlob` automático en montaje de `DocumentPdfActions`, evitar la doble llamada inmediata a `/api/bcv/active` y `router.refresh()` tras SSR, excluir `manifest.webmanifest` y `sw.js` en `src/proxy.ts`, añadir `unoptimized` en `<Image src="/logo.png" ... />` y aplicar `'use cache'` a `getCompanySettings` (o desactivar `partialPrefetching` si no se cachea).
2. **Estabilidad UI, React 19 y código limpio (`M-6`, `M-7`, `B-1`..`B-5`):** Añadir `.catch(() => null)` en los 5 `res.json()` faltantes, estabilizar dependencias de `draft` en `QuoteBuilder` y `DeliveryNoteBuilder`, corregir `setIsPresent(true)` en `Modal`, limpiar listener `fetch` vacío de `public/sw.js`, pasar a `scrypt` asíncrono y depurar código muerto.
