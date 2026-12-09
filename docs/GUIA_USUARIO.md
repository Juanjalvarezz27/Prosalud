# Guía de Uso — ProSalud Servicios Integrales

Guía práctica para la administración (Dueña / Administrador) y el equipo de ventas (Trabajadores).

---

## 1. Acceso al sistema y roles

- Ingresa con tu correo y contraseña en `/login`.
- **Administrador:** acceso total (tasa BCV manual, catálogo, precios, categorías, importación Excel, anulación de notas, descuentos, usuarios y datos de empresa).
- **Trabajador:** puede consultar catálogo y clientes, crear clientes nuevos, emitir y editar cotizaciones, convertir cotizaciones, emitir notas de entrega, registrar pagos y enviar documentos por WhatsApp. No puede modificar precios, aplicar descuentos, anular notas ni fijar tasas manuales.

---

## 2. Tasa BCV (indicador en barra superior)

- La tasa oficial BCV se actualiza automáticamente al iniciar sesión y periódicamente mientras trabajas.
- **Si aparece desactualizada o falla la fuente:**
  1. Haz clic en **Reintentar** en el indicador superior para consultar el proveedor de respaldo.
  2. Si ambas fuentes externas fallan y se requiere operar con la tasa oficial del día, un **Administrador** puede abrir **Tasa manual** en la barra superior, escribir la tasa y guardar (si la variación supera el **35%**, el sistema pedirá confirmación explícita).

---

## 3. Cotizaciones (Presupuestos con vigencia de 7 días)

1. Ve a **Cotizaciones → Nueva cotización**.
2. Selecciona un **cliente registrado** o escribe un nombre rápido si aún no está formalizado en el directorio.
3. Agrega productos (solo aparecen productos con ambos precios completos: Divisas y Referencial).
4. *(Solo Admin)* Si aplica, agrega descuento por línea o descuento global (`%` o monto fijo `$`).
5. Guarda la cotización. Puedes **Descargar PDF**, **Imprimir** o **Enviar por WhatsApp** con enlace público seguro.
6. Las cotizaciones no convertidas caducan automáticamente tras **7 días**.

---

## 4. Notas de Entrega (Emisión y Conversión)

- **Desde una cotización vigente:** abre la cotización y presiona **Convertir a Nota de Entrega**.
  - Debe tener un **cliente formal** (con RIF). Si era cliente rápido, el modal te permite seleccionar o crear el cliente en el mismo paso.
  - Si la tasa BCV cambió desde la fecha de la cotización, el sistema te mostrará el nuevo total en `Bs.` para confirmar antes de emitir.
- **Nota directa:** desde **Notas de entrega → Nueva nota**, selecciona el cliente, los productos y emite (a **Crédito** a 3 días o **Contado** registrando el pago inicial al emitir).
- **Anulación (solo Admin):** abre el detalle de la nota, presiona **Anular** e ingresa un motivo obligatorio (mínimo 5 caracteres). Las notas anuladas no cuentan en ventas ni cobranza y muestran marca de agua **ANULADA** en el PDF.

---

## 5. Cobranza y Registro de Pagos

En **Notas de entrega**, **Cobranza** o desde la **Ficha del cliente**:
- **Pago por monto (`BY_AMOUNT`):** ingresa lo recibido en **Efectivo `$`** y/o **Transferencia / Pago Móvil `Bs.`** (las operaciones en `Bs.` exigen número de referencia de 4 a 30 caracteres). El sistema convierte automáticamente según la tasa BCV vigente y abona en orden a las líneas pendientes.
- **Pago por productos (`BY_PRODUCTS`):** marca línea por línea cuáles productos se cancelan en **Efectivo `$`** (tarifa divisas) y cuáles en **`Bs.`** (tarifa referencial × tasa BCV).
- Desde **Cobranza** y **Panel Principal** puedes enviar recordatorios de pago por **WhatsApp** con el saldo pendiente actualizado.

---

## 6. Actualización masiva de precios y clientes (Solo Admin)

- **Productos (`Productos → Importar Excel`):** sube `Lista_de_Precios_*.xlsx`. Revisa la vista previa (creados, actualizados con comparación de precios y filas con errores) antes de confirmar **Aplicar importación**.
- **Clientes (`Clientes → Importar Excel`):** sube `Directorio_Clientes.xlsx`. Los RIF duplicados se omiten automáticamente sin sobrescribir clientes existentes.

---

## 7. Configuración de empresa (Solo Admin)

Desde el menú lateral (**Empresa**), actualiza razón social, RIF, dirección, teléfonos y logotipo (`PNG` o `JPG`, máximo 512 KB) que aparecen en todos los PDFs de cotizaciones y notas de entrega.
