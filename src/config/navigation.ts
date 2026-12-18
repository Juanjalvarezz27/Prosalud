import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Building2,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Package,
  ReceiptText,
  ShieldCheck,
  Tags,
  Users,
  Wallet,
} from "lucide-react";

export type NavSection = "general" | "operaciones" | "gestion";

export interface NavItem {
  id: string;
  label: string;
  href?: string;
  action?: "company";
  icon: LucideIcon;
  adminOnly?: boolean;
  section: NavSection;
}

export const NAV_SECTION_LABELS: Record<NavSection, string> = {
  general: "General",
  operaciones: "Operaciones",
  gestion: "Gestión",
};

// Navegación principal compartida entre barra lateral y menú hamburguesa móvil
export const APP_NAV_ITEMS: NavItem[] = [
  {
    id: "panel",
    label: "Inicio",
    href: "/",
    icon: LayoutDashboard,
    section: "general",
  },
  {
    id: "estadisticas",
    label: "Estadísticas",
    href: "/estadisticas",
    icon: BarChart3,
    adminOnly: true,
    section: "general",
  },
  {
    id: "cotizaciones",
    label: "Cotizar",
    href: "/cotizaciones",
    icon: ClipboardList,
    section: "operaciones",
  },
  {
    id: "notas",
    label: "Notas de entrega",
    href: "/notas",
    icon: FileText,
    section: "operaciones",
  },
  {
    id: "cobranza",
    label: "Cobranza",
    href: "/cobranza",
    icon: Wallet,
    section: "operaciones",
  },
  {
    id: "facturacion",
    label: "Facturación",
    href: "/facturacion",
    icon: ReceiptText,
    section: "operaciones",
  },
  {
    id: "productos",
    label: "Productos",
    href: "/productos",
    icon: Package,
    section: "gestion",
  },
  {
    id: "categorias",
    label: "Categorías",
    href: "/productos/categorias",
    icon: Tags,
    adminOnly: true,
    section: "gestion",
  },
  {
    id: "clientes",
    label: "Clientes",
    href: "/clientes",
    icon: Users,
    section: "gestion",
  },
  {
    id: "usuarios",
    label: "Usuarios",
    href: "/usuarios",
    icon: ShieldCheck,
    adminOnly: true,
    section: "gestion",
  },
  {
    id: "empresa",
    label: "Empresa",
    action: "company",
    icon: Building2,
    adminOnly: true,
    section: "gestion",
  },
];
