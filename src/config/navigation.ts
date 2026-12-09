import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Building2,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Package,
  ShieldCheck,
  Tags,
  Users,
  Wallet,
} from "lucide-react";

export interface NavItem {
  id: string;
  label: string;
  href?: string;
  action?: "company";
  icon: LucideIcon;
  adminOnly?: boolean;
}

// Navegación principal compartida entre barra lateral y menú hamburguesa móvil
export const APP_NAV_ITEMS: NavItem[] = [
  {
    id: "panel",
    label: "Inicio",
    href: "/",
    icon: LayoutDashboard,
  },
  {
    id: "estadisticas",
    label: "Estadísticas",
    href: "/estadisticas",
    icon: BarChart3,
  },
  {
    id: "cotizaciones",
    label: "Cotizar",
    href: "/cotizaciones",
    icon: ClipboardList,
  },
  {
    id: "notas",
    label: "Notas de entrega",
    href: "/notas",
    icon: FileText,
  },
  {
    id: "cobranza",
    label: "Cobranza",
    href: "/cobranza",
    icon: Wallet,
  },
  {
    id: "productos",
    label: "Productos",
    href: "/productos",
    icon: Package,
  },
  {
    id: "categorias",
    label: "Categorías",
    href: "/productos/categorias",
    icon: Tags,
    adminOnly: true,
  },
  {
    id: "clientes",
    label: "Clientes",
    href: "/clientes",
    icon: Users,
  },
  {
    id: "usuarios",
    label: "Usuarios",
    href: "/usuarios",
    icon: ShieldCheck,
    adminOnly: true,
  },
  {
    id: "empresa",
    label: "Empresa",
    action: "company",
    icon: Building2,
    adminOnly: true,
  },
];
