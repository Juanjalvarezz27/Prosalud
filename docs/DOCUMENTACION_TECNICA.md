# Documentación Técnica — ProSalud

## 1. Arquitectura y Stack

- **Framework:** Next.js `16.4.6` (App Router, Turbopack, React `19.3.0`, TypeScript strict).
- **Base de datos y ORM:** PostgreSQL (Neon) con Prisma `7.10.1` y adaptador `@prisma/adapter-pg` (`pg`).
- **Autenticación:** Sesiones stateless firmadas con HMAC-SHA256 en cookie `prosalud_session` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción) + validación de `tokenVersion` en tabla `User` + protección optimista en [src/proxy.ts](file:///home/juan/Proyectos/Prosalud/src/proxy.ts) y verificación real en servidor (`checkPagePermission` / `requireApiPermission`).
- **Precisión financiera:** Cálculos monetarios exactos con `BigInt` en centavos (2 decimales) y tasas BCV escaladas a 8 decimales (`ROUND_HALF_UP`), sin punto flotante en operaciones críticas.
- **Generación de PDFs:** `pdf-lib` + `@pdf-lib/fontkit` con fuente embebida `Poppins` en memoria (`/api/quotes/[id]/pdf`, `/api/delivery-notes/[id]/pdf` y `/api/public/doc/[token]/pdf`).

---

## 2. Variables de Entorno en Producción (Vercel)

Configurar en **Vercel → Project Settings → Environment Variables**:

| Variable | Requerida | Descripción |
|---|---|---|
| `DATABASE_URL` | Sí | Cadena PostgreSQL de Neon (se recomienda endpoint *pooled* en Vercel, con `?sslmode=require`). |
| `AUTH_SECRET` | Sí | Secreto aleatorio de mínimo 32 caracteres para firmar cookies de sesión y tokens HMAC públicos `/doc/[token]`. |
| `PG_POOL_MAX` | Opcional | Máximo de conexiones por instancia serverless (por defecto `3` en producción, `5` en desarrollo). |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | Solo seed inicial | Usadas únicamente al ejecutar `npm run db:seed` para crear el administrador inicial. |

---

## 3. Despliegue y Operación en Producción (Checklist 11.4–11.8)

1. **Sincronizar esquema en Neon:**
   ```bash
   npx prisma db push
   ```
2. **Crear usuario administrador inicial (si la BD de producción está vacía):**
   ```bash
   ADMIN_EMAIL="admin@prosalud.com" ADMIN_PASSWORD="TuClaveSegura123" npm run db:seed
   ```
3. **Desplegar en Vercel:**
   - Conectar el repositorio GitHub (`main`) en Vercel.
   - Cargar `DATABASE_URL` y `AUTH_SECRET` en Production.
   - Confirmar que el build en Vercel (`next build`) termina sin errores y la URL pública abre `/login`.
4. **Carga de datos reales (`11.5`):**
   - Iniciar sesión como `ADMIN`.
   - Configurar datos y logo en **Empresa**.
   - Importar catálogo desde `docs/Lista_de_Precios_Agosto_2026.xlsx`.
   - Importar clientes desde `docs/Directorio_Clientes.xlsx`.
   - Crear las cuentas de los trabajadores en **Usuarios**.
5. **Verificación de persistencia (`11.6`):**
   - Emitir una prueba o verificar que los registros cargados permanecen intactos tras un *Redeploy* en Vercel.

---

## 4. Comandos de Mantenimiento

```bash
npm run dev          # Desarrollo local
npx tsc --noEmit     # Verificación estricta de tipos
npm test             # Suite completa de pruebas (tests/*.test.ts)
npm run db:generate  # Regenerar cliente Prisma tras cambios en prisma/schema.prisma
npm run db:push      # Aplicar índices o cambios de esquema a PostgreSQL
```

---

## 5. Mejoras Futuras (Post-v1)

- **Módulo de Inventario:** control de stock por producto, descuento automático al emitir notas de entrega, alertas de stock mínimo, entradas de mercancía, lotes y fechas de vencimiento.
- **Almacenamiento externo del logo (Object Storage):** migrar `CompanySettings.logoDataUrl` de columna `TEXT` en PostgreSQL a Vercel Blob / S3.
- **Rate limiting distribuido:** migrar los intentos fallidos de login de memoria de instancia a PostgreSQL o Redis (Upstash) para bloqueo coordinado multi-región.
- **Retención automática de `BcvRate`:** job programado (Vercel Cron) para archivar tasas intradía antiguas conservando el cierre diario.
