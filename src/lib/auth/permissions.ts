import type { SessionRole } from "./session";

// Acciones de la tabla de permisos R12 (fuente de verdad)
export type Permission =
  | "products:read"
  | "products:manage"
  | "products:import"
  | "clients:read"
  | "clients:create"
  | "clients:manage"
  | "quotes:read"
  | "quotes:create_edit"
  | "quotes:delete"
  | "quotes:convert"
  | "notes:read"
  | "notes:create"
  | "payments:create"
  | "discounts:apply"
  | "notes:void"
  | "users:manage"
  | "company:manage"
  | "bcv:set_manual"
  | "stats:read"
  | "fiscal:read"
  | "fiscal:create"
  | "fiscal:void"
  | "fiscal:config";

const PERMISSION_MATRIX: Record<Permission, readonly SessionRole[]> = {
  "products:read": ["ADMIN", "TRABAJADOR"],
  "products:manage": ["ADMIN"],
  "products:import": ["ADMIN"],
  "clients:read": ["ADMIN", "TRABAJADOR"],
  "clients:create": ["ADMIN", "TRABAJADOR"], // S7
  "clients:manage": ["ADMIN"], // S7: trabajador no edita clientes
  "quotes:read": ["ADMIN", "TRABAJADOR"], // R12: todos ven todas las cotizaciones
  "quotes:create_edit": ["ADMIN", "TRABAJADOR"],
  "quotes:delete": ["ADMIN"],
  "quotes:convert": ["ADMIN", "TRABAJADOR"],
  "notes:read": ["ADMIN", "TRABAJADOR"],
  "notes:create": ["ADMIN", "TRABAJADOR"],
  "payments:create": ["ADMIN", "TRABAJADOR"], // S7
  "discounts:apply": ["ADMIN", "TRABAJADOR"],
  "notes:void": ["ADMIN"],
  "users:manage": ["ADMIN"],
  "company:manage": ["ADMIN"],
  "bcv:set_manual": ["ADMIN"],
  "stats:read": ["ADMIN"],
  "fiscal:read": ["ADMIN", "TRABAJADOR"],
  "fiscal:create": ["ADMIN", "TRABAJADOR"],
  "fiscal:void": ["ADMIN"],
  "fiscal:config": ["ADMIN"],
};

const PERMISSION_DENIED_MESSAGES: Partial<Record<Permission, string>> = {
  "products:manage": "Solo el administrador puede crear, editar o desactivar productos y categorías.",
  "products:import": "Solo el administrador puede importar o actualizar precios por Excel.",
  "clients:manage": "Solo el administrador puede editar clientes.",
  "quotes:delete": "Solo el administrador puede eliminar cotizaciones.",
  "notes:void": "No tienes permiso para anular notas de entrega.",
  "discounts:apply": "No tienes permiso para aplicar descuentos.",
  "users:manage": "Solo el administrador puede gestionar usuarios.",
  "company:manage": "Solo el administrador puede editar los datos de la empresa.",
  "bcv:set_manual": "Solo el administrador puede fijar la tasa BCV manualmente.",
  "stats:read": "Solo el administrador puede consultar las estadísticas.",
  "fiscal:void": "Solo el administrador puede anular documentos fiscales.",
  "fiscal:config": "Solo el administrador puede modificar la configuración fiscal.",
};

export function hasPermission(role: SessionRole, permission: Permission): boolean {
  return PERMISSION_MATRIX[permission].includes(role);
}

export function isAdminRole(role: SessionRole): boolean {
  return role === "ADMIN";
}

export function getRoleLabel(role: SessionRole): string {
  return role === "ADMIN" ? "Administrador" : "Trabajador";
}

export function getPermissionDeniedMessage(permission?: Permission): string {
  if (permission && PERMISSION_DENIED_MESSAGES[permission]) {
    return PERMISSION_DENIED_MESSAGES[permission]!;
  }
  return "No tienes permiso para realizar esta acción.";
}
