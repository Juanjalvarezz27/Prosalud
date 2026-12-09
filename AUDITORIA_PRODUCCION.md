# Auditoría Técnica Exhaustiva Pre-Producción — ProSalud

**Fecha:** 2026-12-09  
**Alcance:** Auditoría de solo lectura sobre todo el repositorio (`/home/juan/Proyectos/Prosalud`), incluyendo esquema Prisma/PostgreSQL, 28 API Routes, servicios de negocio, autenticación, generación de PDFs, importadores Excel, componentes React/Next.js 16 y configuración de despliegue en Vercel (Hobby Tier).

---

## 1. Resumen Ejecutivo y Veredicto

### Veredicto General: 🔴 **BLOQUEADO PARA PRODUCCIÓN**

El proyecto presenta una base sólida en varias áreas críticas (aritmética monetaria en centavos con `BigInt`, secuencias atómicas con `ON CONFLICT DO UPDATE`, bloqueos `SELECT ... FOR UPDATE` en pagos y anulaciones, RBAC aplicado en todas las rutas protegidas, `scryptSync` + `timingSafeEqual`, `next/image` con `unoptimized` y `tsc --noEmit` con **0 errores**).

Sin embargo, **no debe desplegarse a producción todavía** debido a **4 hallazgos críticos** que provocan corrupción/truncamiento de datos financieros, fallos `ENOENT` en generación de PDFs sobre Vercel Serverless, bloqueos de 3.5s–7s en el SSR de todas las páginas autenticadas, y **2 errores de ESLint** (`npm run lint` falla con exit code 1).

| Severidad | Cantidad | Resumen de Riesgo |
| --- | :---: | --- |
| 🔴 **CRÍTICOS** | **4** | Truncamiento de saldos de clientes, desfase/aplicación futura de tasa BCV, `ENOENT` de fuentes PDF en Vercel, bloqueo síncrono del SSR por API externa BCV. |
| 🟠 **ALTOS** | **10** | Saturación de pool `max: 3` (15+ queries en Dashboard), payload $O(N^2)$ sin `take`, N+1 en SQL, 18 rutas API sin `try/catch`, rate-limit/idempotencia en memoria, polling BCV agresivo, falta de índices `pg_trgm`/parciales, Base64 en BD/SSR, timeout/ZIP-bomb en Excel, tokens públicos sin expiración. |
| 🟡 **MEDIOS** | **12** | 2 errores de ESLint, pool `pg` serverless, TOCTOU/falta de `FOR UPDATE`, over-fetching con `include`, `DELETE` en peticiones `GET`, `onDelete: Cascade` en pagos, FKs sin índice, SSR desperdiciado en categorías, bug Back/Forward en filtros, hidratación en modales, doble generación de PDF, edge cases de validación/seguridad. |
| 🟢 **MEJORAS** | **6** | Desbordamiento de texto en PDFs, doble consulta `*ByNumber`, 5 warnings de ESLint, hardcodeo de años 2026–2028, consistencia en validación JSON/headers, endurecimiento de utilidades. |
| **TOTAL** | **32** | |

---

### Mapeo del Sistema (Fase 1)

#### 1.1 Stack Exacto Detectado
- **Framework:** Next.js `16.4.6` (App Router, `cacheComponents: true`, Turbopack, `src/proxy.ts` como middleware de borde), React `19.3.0`, TypeScript `5` (`strict: true`).
- **Base de Datos y ORM:** PostgreSQL + Prisma `7.10.1` (`@prisma/client`, `@prisma/adapter-pg`, `pg` `8.23.1`, cliente generado en `src/generated/prisma`).
- **Validación:** Validadores TypeScript propios en `src/lib/*/validation.ts` (sin Zod/Yup).
- **Fetching / Estado:** Server Components + `fetch` nativo + `useState`/`useEffect` + URL search params (`src/hooks/use-url-filters.ts`) + `sonner` (`2.0.8`) para notificaciones.
- **Autenticación:** Sesiones propias con cookie HTTP-only `prosalud_session` firmada con HMAC-SHA256 (`AUTH_SECRET`), `scryptSync` para contraseñas y revocación vía `User.tokenVersion`.
- **PDF y Excel:** `pdf-lib` (`1.17.1`) + `@pdf-lib/fontkit` (`1.1.1`) con fuentes locales `Poppins-*.ttf`; `read-excel-file` (`9.3.20`) para importaciones `.xlsx`.
- **Estilos / UI:** Tailwind CSS `4.3.5`, `lucide-react` (`1.82.0`), PWA mínima (`src/app/manifest.ts`, `public/sw.js`).
- **Chequeos estáticos ejecutados:** `npx tsc --noEmit` (**0 errores**); `npx eslint .` (**2 errores, 5 warnings**).

#### 1.2 Inventario de Modelos de Base de Datos (`prisma/schema.prisma`)
11 modelos: `User`, `BcvRate`, `Category`, `Product`, `Client`, `DocumentSequence`, `Quote`, `QuoteItem`, `DeliveryNote`, `DeliveryNoteItem`, `Payment`, `PaymentMethodEntry`, `PaymentAllocation`, `CompanySettings` (14 tablas en total; 0 cron jobs, 0 webhooks, 0 Server Actions `"use server"`).

#### 1.3 Inventario Completo de Endpoints (28 API Routes)

| # | Ruta | Métodos | Auth / Permiso | Propósito |
| --- | --- | --- | --- | --- |
| 1 | `/api/auth/login` | `POST` | Público (rate-limited) | Login y emisión de cookie `prosalud_session` |
| 2 | `/api/auth/logout` | `POST` | Público (revoca si hay sesión) | Incrementa `tokenVersion` y limpia cookie |
| 3 | `/api/bcv/active` | `GET`, `POST` | `requireApiUser` | Obtiene tasa BCV activa / sincronización manual |
| 4 | `/api/bcv/manual` | `POST` | `bcv:set_manual` (ADMIN) | Registra tasa BCV manual |
| 5 | `/api/categories` | `GET`, `POST` | `products:read` / `products:manage` | Lista categorías con conteo / crea categoría |
| 6 | `/api/categories/[id]` | `PATCH` | `products:manage` (ADMIN) | Renombra o activa/desactiva categoría |
| 7 | `/api/clients` | `GET`, `POST` | `clients:read` / `clients:create` | Lista paginada / crea cliente |
| 8 | `/api/clients/[id]` | `GET`, `PATCH` | `clients:read` / `clients:manage` | Detalle + estado de cuenta / edita cliente |
| 9 | `/api/clients/import/preview` | `POST` | `clients:manage` (ADMIN) | Previsualización paginada de importación Excel |
| 10 | `/api/clients/import/apply` | `POST` | `clients:manage` (ADMIN) | Aplica importación masiva de clientes |
| 11 | `/api/company` | `GET`, `PATCH` | `requireApiUser` / `company:manage` | Lee / actualiza datos y logo de la empresa |
| 12 | `/api/delivery-notes` | `GET`, `POST` | `notes:read` / `notes:create` (+ `discounts:apply`/`payments:create`) | Lista paginada / crea nota de entrega directa |
| 13 | `/api/delivery-notes/[id]` | `GET` | `notes:read` | Detalle inmutable de nota de entrega |
| 14 | `/api/delivery-notes/[id]/payments` | `GET`, `POST` | `notes:read` / `payments:create` | Lista pagos de nota / registra pago atómico |
| 15 | `/api/delivery-notes/[id]/pdf` | `GET` | `notes:read` | Genera PDF de nota de entrega |
| 16 | `/api/delivery-notes/[id]/void` | `POST` | `notes:void` (ADMIN) | Anula nota sin pagos con motivo obligatorio |
| 17 | `/api/products` | `GET`, `POST` | `products:read` / `products:manage` | Lista paginada / crea producto |
| 18 | `/api/products/[id]` | `GET`, `PATCH`, `DELETE` | `products:read` / `products:manage` | Detalle con precio Bs / edita / elimina si sin uso |
| 19 | `/api/products/import/parse` | `POST` | `products:import` (ADMIN) | Parsea y valida estructura de `.xlsx` |
| 20 | `/api/products/import/preview` | `POST` | `products:import` (ADMIN) | Previsualización paginada del plan de importación |
| 21 | `/api/products/import/apply` | `POST` | `products:import` (ADMIN) | Aplica importación transaccional de productos |
| 22 | `/api/public/doc/[token]/pdf` | `GET` | Público (token HMAC) | PDF público para enlaces compartidos por WhatsApp |
| 23 | `/api/quotes` | `GET`, `POST` | `quotes:read` / `quotes:create_edit` (+ `discounts:apply`) | Lista paginada / crea cotización con snapshots |
| 24 | `/api/quotes/[id]` | `GET`, `PATCH`, `DELETE` | `quotes:read` / `quotes:create_edit` / `quotes:delete` | Detalle o prefill / edita / elimina no convertida |
| 25 | `/api/quotes/[id]/convert` | `GET`, `POST` | `quotes:convert` (+ `payments:create`) | Preview de conversión / convierte a nota de entrega |
| 26 | `/api/quotes/[id]/pdf` | `GET` | `quotes:read` | Genera PDF de cotización |
| 27 | `/api/users` | `GET`, `POST` | `users:manage` (ADMIN) | Lista paginada / crea usuario |
| 28 | `/api/users/[id]` | `PATCH` | `users:manage` (ADMIN) | Edita perfil/rol, activa/desactiva o resetea clave |

---

## 2. Mapa de Riesgos de Cuota (Vercel Hobby Tier y Base de Datos)

Los 5 puntos concretos del repositorio que más rápido agotarían el plan gratis de Vercel (Function Invocations, GB-Hours / Timeout 10s, Fast Data Transfer) o saturarían/llenarían PostgreSQL:

1. **Bloqueo síncrono de API externa BCV en cada SSR y cold-start (`src/lib/bcv/service.ts:L266-303`, `src/lib/bcv/providers.ts:L21, L159-222`):** Como `lastAutoSyncAttempt` vive en memoria del proceso y `shouldAttemptAutoBcvSync` reintenta cada 15 minutos incluso cuando la tasa de hoy ya existe, cada cold-start de Vercel en las 15 páginas autenticadas espera hasta **7 segundos** (`3.5s` primario + `3.5s` fallback) más un lock en PostgreSQL antes de emitir HTML. Dispara GB-Hours y acerca las funciones al límite de timeout de 10s.
2. **Polling de BCV al enfocar pestaña cada 2 minutos + 401 en cada 404 (`src/components/layout/app-shell.tsx:L118-196`, `src/app/not-found.tsx:L9-12`):** Cada vez que un trabajador alterna entre WhatsApp y ProSalud (cada 2 min) dispara `GET /api/bcv/active` (invocación de función + consulta auth + lógica BCV). Además, `not-found.tsx` omite `bcvIndicator`, provocando un `fetch` inmediato (401) en cada 404/bot.
3. **Explosión de consultas en Dashboard (`src/lib/dashboard/queries.ts:L429-715, L689-714, L921-957`):** Una sola carga de `/estadisticas` dispara **16 queries** (15 simultáneas en `Promise.all` contra un pool `max: 3`), incluyendo un `findMany` sin `take` de todas las alertas y una serialización $O(N^2)$ de `clientOpenNotes` repetido en cada alerta. Dispara Compute Hours en Postgres, timeouts de pool y Fast Data Transfer en Vercel.
4. **Logo Base64 hasta 750 KB en PostgreSQL sin caché e inlined en `/doc/[token]` (`prisma/schema.prisma:L334`, `src/lib/company/service.ts:L34-41`, `src/app/doc/[token]/page.tsx:L110-112`):** Transfiere hasta ~683 KB de Base64 desde PostgreSQL en cada PDF y en cada vista pública de WhatsApp (inyectándolo en el HTML SSR sin caché del navegador), inflando tanto el egress de BD como el Fast Data Transfer de Vercel.
5. **Búsquedas `ILIKE '%q%'` sin índices `pg_trgm` + SSR completo en `/productos/categorias` + doble generación de PDF (`prisma/schema.prisma:L94, L113`, `src/components/catalog/categories-manager.tsx:L84-87`, `src/components/pdf/document-pdf-actions.tsx:L110, L146`):** Escaneos secuenciales de tabla en cada búsqueda, invocaciones SSR completamente descartadas al filtrar categorías y doble generación `pdf-lib` (preview -> descarga con `?download=1` rompiendo la clave de caché).

---

## 3. Hallazgos Detallados

### 🔴 CRÍTICOS

#### [C1] Truncamiento silencioso de saldos financieros en el estado de cuenta del cliente
- **Archivo y línea:** `src/lib/payments/queries.ts:L606-634`, `src/lib/payments/queries.ts:L665-694`
- **Problema detectado:** `getClientAccountSummary` consulta únicamente las últimas 50 notas de entrega del cliente (`take: 50`, ordenadas por `issuedAt: "desc"`) y luego calcula en JavaScript `totalPendingRef`, `totalPendingDivisas`, `overduePendingRef`, `overduePendingDivisas`, `pendingCount`, `overdueCount` y `paidCount` iterando solo sobre esas 50 filas.
- **Impacto en producción:** **Corrupción silenciosa de información financiera.** Cualquier cliente recurrente con más de 50 notas de entrega tendrá notas impagas o vencidas antiguas omitidas de su deuda total en `/clientes/[id]` y en el modal de detalle de cliente, pudiendo otorgar crédito a un cliente moroso por mostrar saldo `$0`.
- **Solución propuesta:** Calcular el resumen financiero agregado (`totalPendingRef`, `totalPendingDivisas`, `overduePendingRef`, `overduePendingDivisas` y conteos) mediante una consulta SQL dedicada con `FILTER` sobre **todas** las notas no anuladas del `clientId`, manteniendo `take: 50` exclusivamente para la lista visual del historial reciente.

#### [C2] Tasa BCV futura aplicada y desfase de tasa en el pago inicial al convertir cotización
- **Archivo y línea:** `src/lib/delivery-notes/service.ts:L497-500`, `src/lib/delivery-notes/service.ts:L513-520`, `src/lib/delivery-notes/service.ts:L640-648`, `src/lib/delivery-notes/service.ts:L428-431`
- **Problema detectado:**
  1. Dentro de `$transaction` (`L497-500`), `convertQuoteToDeliveryNote` obtiene la tasa con `tx.bcvRate.findFirst({ orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }] })` **sin filtrar** `where: { effectiveDate: { lte: targetEffectiveDate } }` (a diferencia de `getActiveBcvRate` en `src/lib/bcv/service.ts:L122`).
  2. Al registrar `initialPayment` (`L644-645`), pasa `bcvRateValue: preview.currentBcvRate` y `bcvRateDate: preview.currentBcvRateDate` (leídos **antes** de la transacción) en lugar de `activeRateValue` y `activeRateDate` (los guardados en la `DeliveryNote` en `L586-587`).
  3. Además, `L516` compara strings crudos de decimales en vez de `parseRate(...)`, y `L430` usa un límite hardcodeado `Array.from({ length: 100 })` en vez de `preview.lines.length`.
- **Impacto en producción:** **Corrupción financiera.** Si un admin precarga una tasa BCV con fecha futura (p. ej. para el lunes), convertir una cotización aplica la tasa futura y además registra el pago inicial con una tasa distinta a la de la nota de entrega, generando descuadres entre `totalBs`, `bcvRateSnapshot` y el saldo en `ref.`.
- **Solución propuesta:** Agregar `where: { effectiveDate: { lte: getTargetBcvEffectiveDate(emissionNow) } }` en `L497-500`; comparar con `parseRate(activeRateValue) !== parseRate(preview.currentBcvRate)` en `L516`; pasar `bcvRateValue: activeRateValue, bcvRateDate: activeRateDate` en `L644-645`; reemplazar `length: 100` por `preview.lines.length` en `L430`.

#### [C3] Fuentes y logo de PDF no trazados en build serverless (`ENOENT` en Vercel) + caché de promesa envenenada
- **Archivo y línea:** `src/lib/pdf/assets.ts:L20-25`, `src/lib/pdf/assets.ts:L28-51`, `next.config.ts:L3-34`
- **Problema detectado:** `resolveFontPath(fileName)` construye rutas dinámicamente con `path.join(process.cwd(), "src", "lib", "pdf", "fonts", fileName)` y `loadDefaultLogoBytes()` lee `public/logo.png`, pero `next.config.ts` no define `outputFileTracingIncludes`. El trazador de archivos de Vercel (`@vercel/nft`) suele omitir archivos referenciados mediante helpers indirectos. Adicionalmente, `cachedFontsPromise` (`L20`) y `cachedDefaultLogoPromise` (`L21`) cachean la `Promise` sin limpiarla en `.catch()`, dejando la caché permanentemente rechazada ante cualquier fallo puntual de lectura.
- **Impacto en producción:** **Rota la generación de todos los PDFs** (cotizaciones, notas y enlaces públicos de WhatsApp) con error `ENOENT` en Vercel, o fallo irreversible del worker tras un error transitorio de E/S.
- **Solución propuesta:** Añadir `outputFileTracingIncludes: { "/api/**": ["./src/lib/pdf/fonts/*.ttf", "./public/logo.png"] }` en `next.config.ts`, usar rutas literales en `readFile` y limpiar la caché en caso de rechazo:
  ```ts
  cachedFontsPromise = loadPromise.catch((err) => {
    cachedFontsPromise = null;
    throw err;
  });
  ```

#### [C4] Llamadas HTTP externas síncronas al BCV bloqueando el SSR de 15 páginas en cold-starts y cada 15 min
- **Archivo y línea:** `src/lib/bcv/queries.ts:L40-50`, `src/lib/bcv/service.ts:L266-303, L352-388`, `src/lib/bcv/providers.ts:L21, L159-222` (invocado en `src/app/page.tsx:L82` y las otras 14 páginas autenticadas)
- **Problema detectado:** `getBcvIndicatorData` usa `sync = true` por defecto. En `service.ts:L298-300`, `shouldAttemptAutoBcvSync` devuelve `true` pasados 15 minutos desde la creación de la tasa aunque la tasa de hoy **ya esté vigente** (`!isOutdatedOrMissing`), y `lastAutoSyncAttempt` vive en memoria local (se reinicia en cada cold-start de Vercel). Cada SSR bloquea esperando `ve.dolarapi.com` (3.5s timeout) + `open.er-api.com` (3.5s timeout) + transacción DB con `pg_advisory_xact_lock`.
- **Impacto en producción:** Latencia de 3.5s a 7s en la carga de cualquier página ante lentitud o caída de APIs externas, consumo acelerado de **Function Duration (GB-Hours)** en Vercel Hobby y riesgo de superar el timeout de 10s.
- **Solución propuesta:** Hacer que las páginas SSR llamen `getBcvIndicatorData(false)` (solo lectura en BD). Ejecutar la sincronización automática de forma no bloqueante usando `after()` de `next/server` (o un endpoint/cron dedicado) y **únicamente** cuando `isOutdatedOrMissing` sea `true`.

---

### 🟠 ALTOS

#### [A1] 15+ queries simultáneas en `Promise.all` en Dashboard saturando pool `max: 3` + escaneos redundantes
- **Archivo y línea:** `src/lib/dashboard/queries.ts:L429-715`, `src/lib/prisma.ts:L22-27`
- **Problema detectado:** `getDashboardStats` lanza 15 consultas concurrentes en `Promise.all` (más una 16ª en `L866`) sobre un pool `pg` limitado a `max: 3` en producción (`prisma.ts:L23`). Además repite escaneos idénticos: `periodPaymentsAgg` (`L454`) y `periodPaidBreakdownRows` (`L462`) escanean el mismo rango de `Payment JOIN DeliveryNote`; `totalAlertsCount` (`L682-688`) duplica `overdueCount + dueSoonCount` de `receivablesAggRows` (`L672-673`); y las métricas del período actual y anterior se hacen en 6 queries separadas en lugar de 3 con `FILTER`.
- **Impacto en producción:** Una sola visita a `/estadisticas` satura 5x el pool de conexiones, encola 12 queries y puede provocar timeouts de conexión (`connectionTimeoutMillis: 10_000`) bajo tráfico concurrente.
- **Solución propuesta:** Consolidar las consultas redundantes mediante `COUNT/SUM(...) FILTER (WHERE ...)` para reducir de 16 a ~6–7 queries y eliminar `totalAlertsCount` reutilizando `overdueCount + dueSoonCount`.

#### [A2] Over-fetching sin `take` y payload JSON $O(N^2)$ en alertas de cobranza del Dashboard
- **Archivo y línea:** `src/lib/dashboard/queries.ts:L689-714, L864-889, L921-957`, `src/app/estadisticas/page.tsx:L78-82`
- **Problema detectado:** `alertNoteRows` (`L689`) no tiene `take` y carga `items` de todas las notas vencidas o por vencer en la BD; luego `relatedClientNotes` (`L866`) vuelve a consultar sin límite todas las notas abiertas de esos clientes (duplicando lo ya traído). Finalmente, `L921-957` incrusta el arreglo completo `clientOpenNotes` dentro de **cada** alerta individual: un cliente con $k$ alertas duplica sus $k$ notas $k$ veces en el payload RSC enviado al navegador.
- **Impacto en producción:** Crecimiento cuadrático del payload JSON (consumo de Fast Data Transfer en Vercel), uso excesivo de memoria y degradación severa de `/estadisticas` al crecer la cartera.
- **Solución propuesta:** Limitar `alertNoteRows` con `take: 50` (o paginar en servidor), calcular los totales por cliente en SQL y serializar `clientOpenNotesByClientId` como un diccionario deduplicado en lugar de repetirlo por alerta.

#### [A3] Subconsulta correlacionada (N+1 en SQL) en agregación de cartera del Dashboard
- **Archivo y línea:** `src/lib/dashboard/queries.ts:L645-669`
- **Problema detectado:** Dentro de `receivablesAggRows`, el CTE `open_notes` ejecuta una subconsulta correlacionada sobre `DeliveryNoteItem` (`WHERE i."deliveryNoteId" = dn."id" AND i."pendingRefBalance" > 0`) por cada fila de `DeliveryNote` abierta.
- **Impacto en producción:** Escala linealmente con la cantidad de notas abiertas, disparando búsquedas repetidas sobre `DeliveryNoteItem` y consumiendo CPU de PostgreSQL.
- **Solución propuesta:** Pre-agregar `DeliveryNoteItem` en un CTE (`GROUP BY "deliveryNoteId"`) y hacer `LEFT JOIN` contra `open_notes` (similar al patrón plano de `src/lib/payments/queries.ts:L149-171`).

#### [A4] 18 de 28 rutas API carecen de `try/catch` o `withApiErrorHandling`
- **Archivo y línea:** `src/app/api/company/route.ts:L6-39`, `src/app/api/categories/route.ts:L9-87`, `src/app/api/categories/[id]/route.ts:L12-133`, `src/app/api/clients/route.ts:L9-110`, `src/app/api/clients/[id]/route.ts:L14-131`, `src/app/api/clients/import/preview/route.ts:L19-80`, `src/app/api/clients/import/apply/route.ts:L7-49`, `src/app/api/products/route.ts:L9-138`, `src/app/api/products/[id]/route.ts:L16-289`, `src/app/api/products/import/parse/route.ts:L9-50`, `src/app/api/products/import/preview/route.ts:L16-80`, `src/app/api/products/import/apply/route.ts:L7-51`, `src/app/api/quotes/[id]/route.ts:L15-121`, `src/app/api/quotes/[id]/pdf/route.ts:L12-43`, `src/app/api/delivery-notes/[id]/pdf/route.ts:L12-46`, `src/app/api/public/doc/[token]/pdf/route.ts:L20-81`, `src/app/api/users/route.ts:L10-85`, `src/app/api/users/[id]/route.ts:L16-189`
- **Problema detectado:** Solo 10 de 28 endpoints manejan excepciones inesperadas. En las 18 rutas listadas, cualquier error transitorio de PostgreSQL, timeout de pool, error de `pdf-lib` o violación de FK (`P2003`) se propaga sin captura.
- **Impacto en producción:** Next.js responde con una página HTML 500 en lugar de JSON `{ error }`, rompiendo `response.json()` en el frontend y ocultando trazas estructuradas en producción.
- **Solución propuesta:** Envolver todos los handlers de esas 18 rutas con `withApiErrorHandling("<ruta> <MÉTODO>", async () => { ... })` de `src/lib/api/http.ts`.

#### [A5] Rate limiter de login e idempotencia en memoria local (bypass serverless, DoS de bloqueo y caché de 4xx)
- **Archivo y línea:** `src/lib/auth/login-rate-limit.ts:L12, L46-60, L92-96`, `src/lib/api/http.ts:L51-54, L100-107`
- **Problema detectado:**
  1. `buckets` (`login-rate-limit.ts:L12`) y `completedIdempotency`/`inFlightIdempotency` (`http.ts:L53-54`) son `Map` en memoria de proceso; no se comparten entre instancias serverless ni sobreviven cold-starts.
  2. `login-rate-limit.ts:L94` bloquea globalmente por `email:${email}` tras 15 intentos desde cualquier IP, permitiendo a un atacante bloquear el acceso de un ADMIN.
  3. `http.ts:L100` cachea respuestas `200 <= status < 500` durante 5 minutos, reteniendo errores transitorios `400`/`409`.
- **Impacto en producción:** Ataques de fuerza bruta eluden el límite entre instancias; DoS trivial de bloqueo de cuentas admin; reintentos/doble clic en instancias distintas duplican notas o pagos; errores 4xx quedan cacheados 5 minutos.
- **Solución propuesta:** Persistir `IdempotencyRecord` (con clave única `(scope, actorId, key)` + `expiresAt`) y contadores de login en PostgreSQL (o Upstash Redis); limitar login por `pair:${ip}:${email}` e `ip:${ip}` sin bloqueo global por email solo; cachear en `withIdempotency` únicamente respuestas `2xx`.

#### [A6] Polling agresivo de BCV en cliente (`focus`/`visibilitychange` cada 2 min) + invocación 401 en cada 404
- **Archivo y línea:** `src/components/layout/app-shell.tsx:L118-196`, `src/app/not-found.tsx:L9-12`
- **Problema detectado:** `AppShell` dispara `GET /api/bcv/active` cada vez que el usuario vuelve a la pestaña tras solo 2 minutos (`L123`), además de un `setInterval` cada 15 min (`L124`), y coloca el objeto `bcvIndicator` en las dependencias del `useEffect` (`L196`) provocando desmontaje/re-registro en cada `router.refresh()`. Por otro lado, `not-found.tsx` renderiza `<AppShell>` sin `bcvIndicator`, lo que dispara `GET /api/bcv/active` (401) en cada página 404.
- **Impacto en producción:** Consumo constante e innecesario de **Function Invocations** y **Edge Requests** en Vercel Hobby (especialmente al alternar entre WhatsApp y ProSalud, dado que la tasa BCV cambia una vez por día hábil).
- **Solución propuesta:** Consultar `/api/bcv/active` solo si `!indicator?.hasRate || indicator.isOutdated` (o aumentar el intervalo a 30–60 min), reemplazar `bcvIndicator` en las deps por la clave primitiva `ssrBcvKey`, y desactivar la sincronización cuando `bcvIndicator === undefined` (como en `not-found.tsx`).

#### [A7] Escaneos completos de tabla (`ILIKE '%q%'`) sin `pg_trgm` y ausencia de índices parciales de cartera
- **Archivo y línea:** `prisma/schema.prisma:L94, L113-114, L236-241, L263-266` (usado en `src/lib/catalog/filters.ts:L39-49`, `src/lib/clients/queries.ts:L59-77`, `src/lib/delivery-notes/queries.ts:L245-251`, `src/lib/payments/queries.ts:L228-232`, `src/lib/quotes/queries.ts:L190-196`)
- **Problema detectado:**
  1. Los índices B-Tree existentes no pueden acelerar consultas `contains` + `mode: "insensitive"` (`ILIKE '%term%'`), forzando `Seq Scan` en cada búsqueda de productos (hasta 10 tokens), clientes, cotizaciones y notas.
  2. Las consultas de cartera filtran `status <> 'VOIDED' AND pendingRefBalance > 0`, donde la desigualdad (`<>`) en la primera columna del índice `@@index([status, pendingRefBalance, dueDate])` impide escaneos eficientes por rango. `DeliveryNoteItem` carece de índice compuesto/parcial `(deliveryNoteId) WHERE pendingRefBalance > 0`.
- **Impacto en producción:** Aumento sostenido de latencia y horas de cómputo en PostgreSQL a medida que crecen el catálogo y el histórico de notas pagadas/anuladas.
- **Solución propuesta:** Crear una migración SQL con `CREATE EXTENSION IF NOT EXISTS pg_trgm;`, índices `GIN (... gin_trgm_ops)` en columnas de búsqueda principal y dos índices parciales:
  ```sql
  CREATE INDEX idx_dn_open_due ON "DeliveryNote" ("dueDate", "issuedAt", "sequenceNumber")
    WHERE "status" <> 'VOIDED' AND "pendingRefBalance" > 0;
  CREATE INDEX idx_dni_open_by_note ON "DeliveryNoteItem" ("deliveryNoteId")
    WHERE "pendingRefBalance" > 0;
  ```

#### [A8] Logo Base64 (hasta 750 KB) almacenado en PostgreSQL sin caché e inyectado en HTML SSR público
- **Archivo y línea:** `prisma/schema.prisma:L334`, `src/lib/company/service.ts:L34-41`, `src/app/doc/[token]/page.tsx:L110-112, L154-158, L272-276`
- **Problema detectado:** `CompanySettings.logoDataUrl` guarda hasta 750.000 caracteres Base64 directamente en PostgreSQL (TOAST). `getCompanySettings()` no usa caché y lee la columna completa en cada PDF y cada vista de `/doc/[token]`, inyectando el data URL directamente en `<img src={logoSrc} />` del HTML SSR.
- **Impacto en producción:** Inflación severa del egress de PostgreSQL y del **Fast Data Transfer** de Vercel en cada vista de documento compartido por WhatsApp, sin posibilidad de caché HTTP en el navegador.
- **Solución propuesta:** Migrar el logo a Object Storage (Vercel Blob / Cloudflare R2) guardando solo `logoUrl`. Como mitigación inmediata: cachear `getCompanySettings()` con `revalidateTag("company-settings")` y servir el logo mediante un endpoint binario cacheable (`GET /api/company/logo` con `Cache-Control: public, max-age=3600` y `ETag`).

#### [A9] Importaciones Excel con riesgo de timeout (10s), límite de parámetros Postgres y ZIP-bomb
- **Archivo y línea:** `src/lib/catalog/import-service.ts:L27-52, L109-211`, `src/lib/clients/import-service.ts:L52-71, L158-169`, `src/lib/catalog/excel-reader.ts:L129-209`, `src/lib/clients/excel-reader.ts:L125-197`
- **Problema detectado:**
  1. `applyProductsImportFromBuffer` ejecuta lectura de snapshot, planificación en CPU, creación de categorías, `createMany` sin particionar y batches de `UPDATE` todo dentro de una transacción `{ timeout: 9_000 }` después del parseo Excel, rozando el límite de 10s en Vercel Hobby.
  2. `createMany` (7 columnas/fila) y las consultas `IN (...)` no están particionados (fallan si superan 65.535 parámetros en Postgres).
  3. Las 5 rutas de importación llaman `request.formData()` antes de validar `Content-Length`, no verifican magic bytes ZIP (`PK\x03\x04`) y `readXlsxFile` descomprime todo el archivo en memoria antes de comprobar `MAX_EXCEL_ROWS` (5.000).
- **Impacto en producción:** Timeouts HTTP 504 en Vercel, `P2028` de Prisma o OOM-crash del worker ante archivos grandes o `.xlsx` maliciosos.
- **Solución propuesta:** Validar `Content-Length` antes de `formData()`, verificar firma `PK\x03\x04` y tamaño descomprimido del ZIP, particionar `createMany` y consultas `IN` en lotes de 1.000 filas, y usar `UNNEST($1::text[], ...)` para actualizaciones masivas en 1 sola query.

#### [A10] Tokens de documentos públicos (`/doc/[token]`) sin expiración, HMAC de 64 bits y clave compartida
- **Archivo y línea:** `src/lib/whatsapp/public-doc-token.ts:L10-18, L64, L90-163`
- **Problema detectado:** Los tokens v2 truncan HMAC-SHA256 a 16 caracteres hex (64 bits) sin fecha de expiración ni revocación; en v1 se valida `typeof parsed.iat === "number"` (`L151`) pero nunca se comprueba TTL. Además reutiliza `AUTH_SECRET`, acoplando la rotación de sesiones con los enlaces de WhatsApp ya enviados.
- **Impacto en producción:** Un enlace reenviado o filtrado expone indefinidamente PII del cliente (RIF, dirección, teléfono) e historial de pagos sin autenticación; rotar `AUTH_SECRET` por un incidente de seguridad rompe todos los enlaces públicos históricos.
- **Solución propuesta:** Usar una variable dedicada `PUBLIC_DOC_SECRET` (con fallback temporal a `AUTH_SECRET` en verificación), ampliar la firma v2 a 32 caracteres hex (128 bits) y definir una política de expiración o revocación por documento.

---

### 🟡 MEDIOS

#### [M1] 2 errores de ESLint que bloquean `npm run lint` / CI
- **Archivo y línea:** `src/components/delivery-notes/register-payment-modal.tsx:L1016`, `src/components/ui/modal.tsx:L45`
- **Problema detectado:** `npx eslint .` falla con código 1 por:
  1. `react-hooks/refs` en `register-payment-modal.tsx:L1016`: acceso a valor de ref durante el render a través de `renderContainer(...)`.
  2. `react-hooks/set-state-in-effect` en `modal.tsx:L45`: `setIsPresent(true)` invocado síncronamente dentro de `useEffect` cuando `open` cambia a `true`.
- **Impacto en producción:** Pipelines de CI/CD con lint habilitado fallan; `setState` síncrono en efecto provoca renders en cascada al abrir modales y el patrón de refs en render es incompatible con React Compiler / React 19 strict rules.
- **Solución propuesta:** En `modal.tsx`, derivar presencia sin `setIsPresent(true)` en el efecto (ajustando estado en el cierre o usando transición CSS controlada por `open`); en `register-payment-modal.tsx`, evitar pasar o leer referencias mutables durante el render de `renderContainer`.

#### [M2] Configuración de `pg.Pool` en serverless con riesgo de sockets zombis y fallo de `sslmode`
- **Archivo y línea:** `src/lib/prisma.ts:L17-33`
- **Problema detectado:** `keepAlive: true` y `idleTimeoutMillis: 15_000` en Vercel Serverless (donde el contenedor se congela tras responder) provocan que el pooler remoto (Neon/Supabase) cierre la conexión TCP mientras el Lambda duerme, entregando sockets rotos al despertar. Además, `L17-20` reescribe `sslmode=require` a `sslmode=verify-full`, lo que puede fallar en proveedores sin CA en el bundle del sistema.
- **Impacto en producción:** Errores intermitentes `Connection terminated unexpectedly` tras períodos de inactividad o fallo de arranque si el proveedor requiere `sslmode=require` sin `uselibpqcompat=true`.
- **Solución propuesta:** Habilitar `allowExitOnIdle: true`, reducir `idleTimeoutMillis` (p. ej. `5_000`), acotar `PG_POOL_MAX` con `Math.min(..., 20)` y evaluar `@prisma/adapter-neon` o `attachDatabasePool` si se usa Fluid Compute.

#### [M3] Condiciones de carrera TOCTOU y falta de `FOR UPDATE` / advisory lock en mutaciones críticas
- **Archivo y línea:** `src/lib/delivery-notes/service.ts:L119-247`, `src/lib/quotes/service.ts:L302-425`, `src/app/api/products/[id]/route.ts:L60-85`, `src/app/api/quotes/[id]/route.ts:L89-101`, `src/lib/bcv/service.ts:L404-431`
- **Problema detectado:**
  - `createDirectDeliveryNote`, `createQuote` y `updateQuote` validan estado activo de cliente, precios y tasa BCV **fuera** de `$transaction` (incluso `delivery-notes/service.ts:L252-265` tiene `catch` muertos para errores que nunca se lanzan dentro de la transacción).
  - `DELETE /api/products/[id]` y `DELETE /api/quotes/[id]` no bloquean la fila con `FOR UPDATE` ni capturan `P2003`.
  - `setManualBcvRate` no adquiere `pg_advisory_xact_lock('bcv_sync:' || effectiveDate)` (que sí usa `syncAutomaticBcvRate` en `L185`).
- **Impacto en producción:** Documentos emitidos con clientes desactivados o tasas obsoletas bajo ediciones concurrentes; HTTP 500 `P2003` al borrar productos en uso concurrente; una sincronización automática en vuelo puede sobrescribir una tasa manual recién guardada.
- **Solución propuesta:** Revalidar cliente activo y tasa BCV dentro de `$transaction`, añadir `SELECT ... FOR UPDATE` + captura de `P2003` en ambos `DELETE`, y adquirir el mismo `pg_advisory_xact_lock` en `setManualBcvRate`.

#### [M4] Over-fetching con `include` en listados principales + 4 queries globales por cada paginación de cobranza
- **Archivo y línea:** `src/lib/payments/queries.ts:L249-278, L409-422, L502-515`, `src/lib/delivery-notes/queries.ts:L346-373`, `src/lib/quotes/queries.ts:L266-276`
- **Problema detectado:** `listClientReceivables`, `listReceivables`, `listDeliveryNotes` y `listQuotes` usan `include` en vez de `select` explícito (trayendo columnas no usadas como `notes`, `voidReason`, `clientAddressSnapshot` y todos los `payments` por nota sin límite). Además, `listReceivables` y `listClientReceivables` ejecutan 4 queries globales de resumen en cada cambio de página o filtro.
- **Impacto en producción:** Payloads internos inflados, mayor latencia de serialización y 4x consultas extra en cada interacción de `/cobranza`.
- **Solución propuesta:** Reemplazar `include` por `select` estricto y unificar las 4 queries de resumen global de cobranza en 1 sola consulta SQL con `FILTER`.

#### [M5] `DELETE` perezoso (`purgeExpiredQuotes`) ejecutado en peticiones `GET` con cooldown en memoria
- **Archivo y línea:** `src/lib/quotes/queries.ts:L96-129, L248, L327`, `src/lib/delivery-notes/service.ts:L277`
- **Problema detectado:** `lastPurgeAtMs` es una variable en memoria ineficaz en serverless, y `getQuoteDetail` (`L327`) + `getQuoteConversionPreview` (`L277`) llaman `purgeExpiredQuotes()` **sin throttling** en rutas de solo lectura (`GET`).
- **Impacto en producción:** Cada lectura de detalle o preview de conversión ejecuta un `DELETE FROM "Quote"` (con cascada a `QuoteItem`), generando bloqueos de escritura, WAL bloat y latencia adicional en `GET`.
- **Solución propuesta:** Excluir cotizaciones vencidas no convertidas directamente en la cláusula `WHERE` de lectura y mover el borrado físico a un Vercel Cron diario.

#### [M6] `onDelete: Cascade` peligroso en tablas financieras y `BcvRate` sin política de retención
- **Archivo y línea:** `prisma/schema.prisma:L50-61, L148, L282, L305, L316`, `src/lib/bcv/service.ts:L219-239`
- **Problema detectado:** `Payment.deliveryNote` usa `onDelete: Cascade` (arrastrando `PaymentMethodEntry` y `PaymentAllocation`), por lo que cualquier borrado accidental de una `DeliveryNote` destruye registros contables. `Quote.convertedToDeliveryNoteId` duplica `DeliveryNote.quoteId` sin FK. Además, `BcvRate` es append-only sin retención y puede alternar inserciones si las dos APIs difieren en precisión decimal.
- **Impacto en producción:** Riesgo de pérdida irreversible de historial de pagos y crecimiento innecesario de `BcvRate`.
- **Solución propuesta:** Cambiar `Payment.deliveryNote` a `onDelete: Restrict` y deduplicar/limitar inserciones repetidas de `BcvRate` por `(effectiveDate, value, source)`.

#### [M7] Claves foráneas sin índice e índices redundantes/no usados
- **Archivo y línea:** `prisma/schema.prisma:L55, L60, L105, L163, L225`
- **Problema detectado:** Faltan índices en las FKs `BcvRate.createdById`, `Client.createdById` y `DeliveryNote.voidedById`, y en `BcvRate.source` (filtrado en `src/lib/bcv/queries.ts:L79`). Por contra, `Quote @@index([convertedAt])` es prefijo redundante de `@@index([convertedAt, createdAt])` y `BcvRate @@index([createdAt, id])` no se usa.
- **Impacto en producción:** Escaneos secuenciales en operaciones sobre `User` y sobrecosto innecesario en escrituras por índices redundantes.
- **Solución propuesta:** Añadir `@@index([createdById])` en `BcvRate` y `Client`, `@@index([voidedById])` en `DeliveryNote`, `@@index([source, effectiveDate])` en `BcvRate`, y eliminar los dos índices redundantes/sin uso.

#### [M8] Búsqueda local en `/productos/categorias` dispara SSR completo descartado y bloquea streaming
- **Archivo y línea:** `src/components/catalog/categories-manager.tsx:L84-87, L111-115`, `src/app/productos/categorias/page.tsx:L63-68`
- **Problema detectado:** `CategoriesManager` filtra en memoria sobre `useState(initialCategories)`, pero usa `useUrlSearchFilters` que ejecuta `router.replace("/productos/categorias?q=...")` en cada búsqueda, disparando una invocación SSR completa cuyo resultado es ignorado por `useState`. Además `CategoriasPage` hace `await searchParams` fuera de `<React.Suspense>`.
- **Impacto en producción:** Invocaciones de Vercel y consultas a PostgreSQL 100% desperdiciadas en cada búsqueda de categorías y bloqueo del streaming inicial.
- **Solución propuesta:** Usar `React.useState(initialSearch)` local en `CategoriesManager` y mover `await searchParams` dentro del componente hijo envuelto en `<React.Suspense>`.

#### [M9] `useUrlSearchFilters` secuestra la navegación Atrás/Adelante del navegador y dispara SSR duplicado
- **Archivo y línea:** `src/hooks/use-url-filters.ts:L13, L25-32`
- **Problema detectado:** `query` se inicializa una sola vez con `useState(initialQuery)` y nunca se sincroniza cuando `initialQuery` cambia por navegación Back/Forward. El `useEffect` (`L25-32`) detecta `trimmed !== initialQuery` y 300ms después vuelve a hacer `router.replace` con el valor viejo, revirtiendo la navegación del usuario.
- **Impacto en producción:** Botón "Atrás" roto en todas las vistas de listado (`/clientes`, `/productos`, `/cotizaciones`, `/notas`, `/cobranza`, `/usuarios`) e invocaciones SSR extra en Vercel.
- **Solución propuesta:** Sincronizar `query` cuando cambie `initialQuery` (guardando `prevInitialQuery` en estado o ref) antes de disparar `applyFilter`.

#### [M10] Riesgo de error de hidratación en `Modal`/`BottomSheet` y doble portal en `OrderLinesEditor`
- **Archivo y línea:** `src/components/ui/modal.tsx:L87-89, L187-189`, `src/components/quotes/order-lines-editor.tsx:L292-295`, `src/components/delivery-notes/delivery-notes-page-client.tsx:L41-46`
- **Problema detectado:** `Modal`, `BottomSheet` y `OrderLinesEditor` bifurcan el render con `typeof document === "undefined"`. Al abrir deep links SSR con modal abierto (`/notas?new=1`, `/notas?noteId=...`, `/cotizaciones?quoteId=...`), SSR emite `null` y la hidratación inicial intenta montar `createPortal(...)`. Además `OrderLinesEditor` envuelve `<Modal>` en un segundo `createPortal` redundante.
- **Impacto en producción:** Advertencias/errores de hidratación en React 19 y re-renders innecesarios al cargar enlaces directos.
- **Solución propuesta:** Eliminar el `createPortal` redundante en `OrderLinesEditor` y usar `useSyncExternalStore(() => () => {}, () => true, () => false)` en `Modal`/`BottomSheet` para montar portales únicamente post-hidratación.

#### [M11] Doble generación de PDF en servidor por cache miss entre vista previa y descarga
- **Archivo y línea:** `src/components/pdf/document-pdf-actions.tsx:L110, L146`, `src/lib/pdf/client-download.ts:L14-16`, `src/app/api/public/doc/[token]/pdf/route.ts:L53, L78`
- **Problema detectado:** `DocumentPdfActions` cachea la vista previa bajo `${pdfUrl}::${cacheKey}` (`L110`), pero el botón "Descargar PDF" solicita `${pdfUrl}?download=1` (`L146`), generando otra clave de caché y disparando una segunda generación completa en servidor. En `/doc/[token]`, el PDF público responde `Cache-Control: no-store`, regenerando el PDF al pasar del `<iframe>` a descargar.
- **Impacto en producción:** Doble consumo de Function Invocations, CPU (`pdf-lib`) y Fast Data Transfer por cada usuario que previsualiza y descarga un documento.
- **Solución propuesta:** Usar `cacheKey ?? url` como clave en `pdfBlobCache` (descargando desde el mismo `pdfUrl` sin `?download=1`) y devolver `Cache-Control: private, max-age=60` en `/api/public/doc/[token]/pdf`.

#### [M12] Edge cases críticos de validación y seguridad (`money.ts`, logo WEBP, `sanitizeNextPath`, CSRF `Origin`, logs crudos)
- **Archivo y línea:** `src/lib/money.ts:L46-61`, `src/lib/company/validation.ts:L12-13, L54, L182`, `src/lib/auth/session.ts:L16-20, L90-98`, `src/proxy.ts:L49-54`, `src/lib/api/http.ts:L37`
- **Problema detectado:**
  1. `parseDecimalToScaled` (`money.ts:L53-54`) transforma cualquier string con `,` y `.` como formato venezolano: un número en formato US como `"1,234.56"` se convierte silenciosamente en `"1.23456"` (error de 1000x en `parseRate`); además `number.toString()` falla con notación científica (`1e-7`).
  2. `company/validation.ts:L182` promete soporte WEBP en el mensaje de error pero `VALID_LOGO_DATA_URL_RE` (`L54`) lo rechaza, y `COMPANY_LOGO_MAX_BYTES` (`L12`) nunca se verifica sobre los bytes decodificados.
  3. `AUTH_SECRET` solo exige 16 caracteres (`session.ts:L16`) y `sanitizeNextPath` (`L90-98`) no rechaza caracteres de control ni rutas `/api/*`.
  4. No existe validación de `Origin`/`Sec-Fetch-Site` en mutaciones `/api/*` (especialmente relevante en `/api/auth/logout` que es público y revoca `tokenVersion`).
  5. Los 5 `console.error` pasan el objeto de error crudo (posible exposición de parámetros/PII en logs).
- **Impacto en producción:** Corrupción silenciosa de montos si entran decimales US; confusión al subir logos; endurecimiento incompleto contra CSRF/open-redirect y ruido/PII en logs.
- **Solución propuesta:** Detectar separador decimal comparando `lastIndexOf(".")` vs `lastIndexOf(",")` en `money.ts`; retirar "o WEBP" del mensaje y validar tamaño real decodificado en `company/validation.ts`; exigir `>= 32` chars en `AUTH_SECRET`; validar `Origin`/`Host` en mutaciones en `proxy.ts`; crear un logger estructurado con redacción.

---

### 🟢 MEJORAS

#### [B1] Desbordamiento y colisión de texto en encabezados y pies de página de PDFs multipágina
- **Archivo y línea:** `src/lib/pdf/layout.ts:L191-209, L291-308`, `src/lib/pdf/delivery-note-pdf.ts:L641-655`
- **Problema detectado:** `company.businessName` (hasta 150 chars) en encabezados compactos, `leftFooter` en pies de página y `headerLine` en historial de pagos se dibujan sin límite de ancho, pudiendo solaparse con el logo o las columnas alineadas a la derecha.
- **Impacto en producción:** PDFs con texto superpuesto cuando el nombre de empresa, teléfonos o creador son extensos.
- **Solución propuesta:** Agregar un helper `truncateTextToWidth(text, font, size, maxWidth)` con elipsis (`…`) y aplicarlo en esos tres bloques.

#### [B2] Doble consulta `*ByNumber`, lectura repetitiva de categorías y lock prolongado en `DocumentSequence`
- **Archivo y línea:** `src/lib/delivery-notes/queries.ts:L542-552`, `src/lib/quotes/queries.ts:L391-401`, `src/lib/catalog/queries.ts:L93-100, L136-160`, `src/lib/delivery-notes/service.ts:L155-247`
- **Problema detectado:** `getDeliveryNoteDetailByNumber` y `getQuoteDetailByNumber` hacen dos `findUnique` secuenciales; `listProductsPaginated` consulta todas las categorías en cada página; y `getNextDeliveryNoteSequence(tx)` retiene el lock de `DocumentSequence` mientras se ejecutan las 5 queries de `applyValidatedPaymentInTx`.
- **Impacto en producción:** Latencia adicional y mayor contención bajo emisión simultánea de notas.
- **Solución propuesta:** Unificar consultas `*ByNumber` en un único `findUnique`, cachear categorías activas y evitar el `SELECT FOR UPDATE` redundante en `applyValidatedPaymentInTx` cuando la nota acaba de crearse en la misma transacción.

#### [B3] 5 warnings de ESLint y `src/generated/**` sin ignorar en la configuración
- **Archivo y línea:** `src/components/quotes/order-lines-editor.tsx:L96`, `src/components/quotes/quotes-list.tsx:L108`, `src/components/ui/select.tsx:L154`, `src/lib/dashboard/queries.ts:L732`, `src/lib/payments/queries.ts:L15`, `eslint.config.mjs:L9-15`
- **Problema detectado:** Variables/imports sin usar (`activeStatus`, `validPaymentsCount`, `sumPendingDivisasCents`), dependencia faltante en `useMemo` (`totals`), `aria-invalid` sobre `role="button"` en `Select`, y ausencia de `src/generated/**` en `globalIgnores`.
- **Impacto en producción:** Código muerto, posible accesibilidad inconsistente y lint más lento al analizar código generado por Prisma.
- **Solución propuesta:** Limpiar los 3 símbolos sin uso, corregir deps de `useMemo`, ajustar el atributo ARIA en `select.tsx` y añadir `"src/generated/**"` a `eslint.config.mjs`.

#### [B4] Años hardcodeados `2026–2028` en Dashboard y componentes BCV huérfanos
- **Archivo y línea:** `src/components/dashboard/dashboard-filters-bar.tsx:L30-34`, `src/components/bcv/bcv-rates-list.tsx`, `src/components/bcv/manual-rate-modal.tsx`
- **Problema detectado:** `YEAR_OPTIONS` está fijado estáticamente a `[2026, 2027, 2028]`; los dos componentes en `src/components/bcv/` no tienen ruta activa que los renderice.
- **Impacto en producción:** En 2029 el selector de año quedará obsoleto; código muerto que aumenta mantenimiento.
- **Solución propuesta:** Calcular el rango de años dinámicamente a partir del año actual (`2026..currentYear + 1`) y eliminar o conectar los componentes BCV sin uso.

#### [B5] Inconsistencia al parsear JSON en APIs, `X-Frame-Options` en PDFs autenticados y regex de `proxy.ts`
- **Archivo y línea:** `src/app/api/categories/[id]/route.ts:L36-43`, `src/app/api/products/[id]/route.ts:L134-143`, `src/app/api/users/[id]/route.ts:L41-50, L142-152`, `next.config.ts:L21-31`, `src/proxy.ts:L8-16`
- **Problema detectado:** Varias rutas usan `request.json().catch(() => null)` cayendo silenciosamente en ramas por defecto ante payloads malformados o `action` desconocidos; `X-Frame-Options: DENY` aplica a `/api/quotes/[id]/pdf` y `/api/delivery-notes/[id]/pdf`; y `isPublicAsset` en `proxy.ts` omite rutas `/api/*` que terminen en `.js`/`.png`.
- **Impacto en producción:** Respuestas 400 menos claras y comportamiento inconsistente en rutas malformadas.
- **Solución propuesta:** Estandarizar `readJsonObject(request)` + allowlist de `action`, añadir `SAMEORIGIN` a las dos rutas PDF autenticadas y excluir `/api/` en `isPublicAsset`.

#### [B6] Endurecimiento menor en utilidades compartidas y configuración
- **Archivo y línea:** `src/lib/draft-storage.ts:L3-12`, `src/lib/pagination.ts:L95-100`, `src/lib/format.ts:L11-22`, `src/lib/money.ts:L222-235`, `src/lib/payments/service.ts:L217-220`, `prisma7.config.ts:L12`
- **Problema detectado:** `loadLocalDraft` confía en `JSON.parse(raw) as T` sin validar ni limpiar borradores por usuario al cerrar sesión; `pagination.ts` acepta cualquier `sort` si se omite `allowedSorts`; `calculateCashUsdNeededForRemainingRef` no valida denominadores `<= 0n`; `formatNumberVe` usa `.toFixed` flotante; se usa `$queryRawUnsafe` con parámetros donde `$queryRaw` aplica; `prisma7.config.ts` no valida `DATABASE_URL`.
- **Impacto en producción:** Riesgos menores de runtime ante cambios de esquema en `localStorage` o uso futuro descuidado de helpers.
- **Solución propuesta:** Añadir validación opcional y namespace por `userId` en borradores, restringir `sort` por defecto, validar denominadores positivos en `money.ts`, migrar a `$queryRaw` y validar `DATABASE_URL` en `prisma7.config.ts`.

---

## 4. Plan de Corrección por Fases

### Lote 1: Bloqueadores Críticos de Producción y CI (Prioridad Inmediata)
1. **[C1]** Corregir cálculo de resumen financiero en `getClientAccountSummary` (`src/lib/payments/queries.ts`) mediante agregación SQL completa independiente del `take: 50`.
2. **[C2]** Corregir `convertQuoteToDeliveryNote` (`src/lib/delivery-notes/service.ts`): filtro `effectiveDate <= targetEffectiveDate`, pasar `activeRateValue`/`activeRateDate` a `initialPayment`, comparar con `parseRate` y quitar límite `100`.
3. **[C3]** Añadir `outputFileTracingIncludes` en `next.config.ts` y limpieza de promesas rechazadas en `src/lib/pdf/assets.ts`.
4. **[C4]** Desacoplar la sincronización BCV del SSR (`getBcvIndicatorData(false)` + sincronización diferida/condicional solo cuando `isOutdatedOrMissing`).
5. **[M1]** Corregir los 2 errores de ESLint (`register-payment-modal.tsx:L1016` y `modal.tsx:L45`) para que `npm run lint` pase en verde.

### Lote 2: Base de Datos, Índices, Concurrencia y Resiliencia Backend
1. **[A1, A2, A3]** Consolidar las 16 queries del Dashboard a ~6–7, limitar `alertNoteRows` con `take`, deduplicar `clientOpenNotes` y reemplazar la subconsulta correlacionada por un CTE agrupado.
2. **[A4]** Envolver las 18 rutas API faltantes con `withApiErrorHandling`.
3. **[A7, M6, M7]** Crear migración SQL con `pg_trgm`, índices parciales para `DeliveryNote`/`DeliveryNoteItem` abiertos, índices en FKs faltantes, limpieza de índices redundantes y `onDelete: Restrict` en `Payment.deliveryNote`.
4. **[A5, M2, M3, M4, M5]** Mover idempotencia/rate-limit a PostgreSQL (y solo cachear `2xx`), ajustar `pg.Pool` para serverless, cerrar TOCTOU/`FOR UPDATE`/advisory lock en `setManualBcvRate`, reemplazar `include` por `select` y retirar `purgeExpiredQuotes` de los `GET`.
5. **[A9, A10, M12]** Hardening de importaciones Excel (lotes de 1.000, `UNNEST`, magic bytes + `Content-Length`), `PUBLIC_DOC_SECRET` + firma 128-bit en tokens públicos, fix de `money.ts` y logger estructurado.

### Lote 3: Vercel Hobby Tier, Frontend y Limpieza Final
1. **[A6]** Reducir polling de BCV en `AppShell` y evitar el fetch 401 en `not-found.tsx`.
2. **[A8, M11]** Servir el logo vía endpoint cacheable `/api/company/logo` (o Blob Storage), cachear `getCompanySettings()` y unificar la clave de caché de `pdfBlobCache` entre preview y descarga.
3. **[M8, M9, M10]** Corregir filtro local en `/productos/categorias`, sincronizar `useUrlSearchFilters` con Back/Forward y resolver hidratación en `Modal`/`OrderLinesEditor`.
4. **[B1–B6]** Truncado de texto en PDFs, optimización `*ByNumber`, limpieza de los 5 warnings de ESLint, rango dinámico de años y mejoras menores en utilidades.
