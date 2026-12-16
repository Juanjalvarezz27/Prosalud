"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calculator, FileSpreadsheet, Plus, Tag } from "lucide-react";
import { AppShell } from "@/src/components/layout/app-shell";
import { ProductsList } from "@/src/components/catalog/products-list";
import { ProductFormModal } from "@/src/components/catalog/product-form-modal";
import { ProductImportClient } from "@/src/components/catalog/product-import-client";
import { Button, Modal } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import type { ProductListResponse } from "@/src/lib/catalog/queries";

interface ProductsPageClientProps {
  initialData: ProductListResponse;
  canManage: boolean;
  bcvIndicator?: BcvIndicatorData;
  userName: string;
  userRole: "admin" | "trabajador";
}

export function ProductsPageClient({
  initialData,
  canManage,
  bcvIndicator,
  userName,
  userRole,
}: ProductsPageClientProps) {
  const router = useRouter();
  const [newProductOpen, setNewProductOpen] = React.useState(false);
  const [importModalOpen, setImportModalOpen] = React.useState(false);
  const [refreshToken, setRefreshToken] = React.useState(0);

  const handleProductsChanged = () => {
    setRefreshToken((current) => current + 1);
    router.refresh();
  };

  const headerActions = canManage ? (
    <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
      <Link
        href="/productos/costos"
        className="ps-pressable inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/60 px-3 py-1.5 text-xs font-semibold text-[var(--ps-teal-700)] shadow-xs transition hover:bg-[var(--ps-teal-soft)] sm:min-h-8 sm:w-auto sm:py-0"
      >
        <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
        Estructura de costos
      </Link>
      <Button
        variant="outline"
        size="sm"
        className="w-full sm:w-auto"
        onClick={() => setImportModalOpen(true)}
      >
        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
        Importar Excel
      </Button>
      <Link
        href="/productos/categorias"
        className="ps-pressable inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ps-text)] shadow-xs transition hover:bg-[var(--ps-surface-subtle)] sm:min-h-8 sm:w-auto sm:py-0"
      >
        <Tag className="h-3.5 w-3.5" aria-hidden="true" />
        Gestionar categorías
      </Link>
      <Button
        size="sm"
        className="w-full sm:w-auto"
        onClick={() => setNewProductOpen(true)}
        data-action="new-product"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Nuevo producto
      </Button>
    </div>
  ) : null;

  return (
    <AppShell
      title="Productos"
      subtitle="Catálogo de productos con precios en Divisas y Referencial"
      headerActions={headerActions}
      bcvIndicator={bcvIndicator}
      userName={userName}
      userRole={userRole}
    >
      <ProductsList
        key={refreshToken}
        initialData={initialData}
        canManage={canManage}
      />
      {canManage ? (
        <>
          <ProductFormModal
            open={newProductOpen}
            onClose={() => setNewProductOpen(false)}
            categories={initialData.categories}
            onSaved={handleProductsChanged}
          />
          <Modal
            open={importModalOpen}
            onClose={() => setImportModalOpen(false)}
            title="Importar catálogo"
            description="Carga y actualización masiva de precios desde Excel (.xlsx)"
            titleIcon={
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            }
            size="2xl"
          >
            <ProductImportClient
              onClose={() => setImportModalOpen(false)}
              onImported={handleProductsChanged}
            />
          </Modal>
        </>
      ) : null}
    </AppShell>
  );
}
