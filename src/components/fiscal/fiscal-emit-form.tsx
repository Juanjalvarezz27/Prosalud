"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Badge, Button, Card, Input, Modal, Select, Textarea } from "@/src/components/ui";
import type { BcvIndicatorData } from "@/src/lib/bcv/labels";
import { addCaracasDays, formatCalendarDateIso, getCaracasCalendarDate } from "@/src/lib/dates";
import {
  calculateFiscalDocument,
  convertRefUsdToBsCents,
} from "@/src/lib/fiscal/calculator";
import type { PendingDeliveryNoteForFiscalDto } from "@/src/lib/fiscal/service";
import {
  TIPO_DOCUMENTO_LABELS,
  TIPO_IMPUESTO_LABELS,
  type CondicionPagoFiscal,
  type ConfiguracionFiscalDto,
  type FacturaFiscalDetailDto,
  type TipoDocumentoFiscal,
  type TipoImpuestoFiscal,
} from "@/src/lib/fiscal/types";
import {
  formatCorrelativo,
  formatNumeroControl,
  isValidVenezuelanRif,
  normalizeRifFiscal,
} from "@/src/lib/fiscal/validation";
import { formatCentsVe } from "@/src/lib/format";
import { centsToDecimalString, parseDecimalToScaled } from "@/src/lib/money";
import { notify } from "@/src/lib/notify";

interface EditableLine {
  uid: string;
  productoId: string | null;
  codigo: string;
  descripcion: string;
  cantidad: string;
  precioBs: string;
  tipoImpuesto: TipoImpuestoFiscal;
}

interface CatalogClient {
  id: string;
  name: string;
  rif: string;
  address: string | null;
  domicilioFiscal: string | null;
  phone: string | null;
}

interface CatalogProduct {
  id: string;
  description: string;
  categoryName: string;
  priceReferencial: string;
  tipoImpuesto: TipoImpuestoFiscal;
}

interface FiscalEmitFormProps {
  config: ConfiguracionFiscalDto;
  bcvIndicator: BcvIndicatorData;
  canEditBcvRate: boolean;
  derivedFrom?: {
    tipo: "NOTA_CREDITO" | "NOTA_DEBITO";
    factura: FacturaFiscalDetailDto;
  } | null;
  onCancelDerived?: () => void;
  onEmitted: (doc: FacturaFiscalDetailDto) => void;
}

function makeUid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Formulario guiado anti-errores para emisión de Factura, Nota de Crédito y Nota de Débito
export function FiscalEmitForm({
  config,
  bcvIndicator,
  canEditBcvRate,
  derivedFrom = null,
  onCancelDerived,
  onEmitted,
}: FiscalEmitFormProps) {
  const [tipoDocumento, setTipoDocumento] = React.useState<TipoDocumentoFiscal>(
    derivedFrom?.tipo ?? "FACTURA"
  );
  const [notaEntregaId, setNotaEntregaId] = React.useState<string | null>(null);
  const [notaEntregaNumero, setNotaEntregaNumero] = React.useState<string | null>(
    null
  );

  // Cliente
  const [clienteId, setClienteId] = React.useState<string | null>(
    derivedFrom?.factura.clienteId ?? null
  );
  const [clienteNombre, setClienteNombre] = React.useState(
    derivedFrom?.factura.clienteNombre ?? ""
  );
  const [clienteRif, setClienteRif] = React.useState(
    derivedFrom?.factura.clienteRif ?? ""
  );
  const [clienteDomicilioFiscal, setClienteDomicilioFiscal] = React.useState(
    derivedFrom?.factura.clienteDomicilioFiscal ?? ""
  );
  const [clienteTelefono, setClienteTelefono] = React.useState(
    derivedFrom?.factura.clienteTelefono ?? ""
  );
  const [savingDomicilio, setSavingDomicilio] = React.useState(false);

  // Condición y tasa BCV
  const [condicionPago, setCondicionPago] =
    React.useState<CondicionPagoFiscal>(
      derivedFrom?.factura.condicionPago ?? "CONTADO"
    );
  const defaultDueIso = React.useMemo(
    () => formatCalendarDateIso(addCaracasDays(getCaracasCalendarDate(), 10)),
    []
  );
  const [fechaVencimiento, setFechaVencimiento] = React.useState(defaultDueIso);

  const initialRate = bcvIndicator.value
    ? Number(bcvIndicator.value).toFixed(4)
    : "";
  const [tasaBcv, setTasaBcv] = React.useState(initialRate);
  const [tasaManualEdited, setTasaManualEdited] = React.useState(false);
  const [fechaTasaBcv] = React.useState(
    bcvIndicator.effectiveDate ?? formatCalendarDateIso(getCaracasCalendarDate())
  );
  const [montoDivisasBs, setMontoDivisasBs] = React.useState("");
  const [observaciones, setObservaciones] = React.useState("");

  // Líneas
  const [lines, setLines] = React.useState<EditableLine[]>(() => {
    if (derivedFrom) {
      return derivedFrom.factura.items.map((it) => ({
        uid: makeUid(),
        productoId: it.productoId,
        codigo: it.codigo ?? "",
        descripcion: it.descripcion,
        cantidad: String(Number(it.cantidad)),
        precioBs: it.precioUnitarioBaseBs,
        tipoImpuesto: it.tipoImpuesto,
      }));
    }
    return [];
  });

  // Buscadores
  const [noteQuery, setNoteQuery] = React.useState("");
  const [pendingNotes, setPendingNotes] = React.useState<
    PendingDeliveryNoteForFiscalDto[]
  >([]);
  const [loadingNotes, setLoadingNotes] = React.useState(false);
  const [showNotesPicker, setShowNotesPicker] = React.useState(false);

  const [clientQuery, setClientQuery] = React.useState("");
  const [clientResults, setClientResults] = React.useState<CatalogClient[]>([]);
  const [productQuery, setProductQuery] = React.useState("");
  const [productResults, setProductResults] = React.useState<CatalogProduct[]>(
    []
  );

  // Modal de confirmación pre-emisión (cruce con talonario físico)
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [numeroDocInput, setNumeroDocInput] = React.useState("");
  const [numeroControlInput, setNumeroControlInput] = React.useState("");
  const [emitting, setEmitting] = React.useState(false);

  // Cargar notas de entrega pendientes cuando se abre el selector
  React.useEffect(() => {
    if (!showNotesPicker) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingNotes(true);
      fetch(
        `/api/fiscal/notas-entrega-pendientes?search=${encodeURIComponent(noteQuery)}`,
        { cache: "no-store" }
      )
        .then((r) => r.json())
        .then((d: { notes?: PendingDeliveryNoteForFiscalDto[] }) => {
          if (active) setPendingNotes(d.notes ?? []);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingNotes(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [showNotesPicker, noteQuery]);

  // Buscador de clientes
  React.useEffect(() => {
    const q = clientQuery.trim();
    const timer = window.setTimeout(() => {
      if (q.length < 2) {
        setClientResults([]);
        return;
      }
      fetch(
        `/api/fiscal/catalogo?tipo=clientes&q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      )
        .then((r) => r.json())
        .then((d: { clients?: CatalogClient[] }) =>
          setClientResults(d.clients ?? [])
        )
        .catch(() => {});
    }, q.length < 2 ? 0 : 220);
    return () => window.clearTimeout(timer);
  }, [clientQuery]);

  // Buscador de productos
  React.useEffect(() => {
    const q = productQuery.trim();
    const timer = window.setTimeout(() => {
      if (q.length < 2) {
        setProductResults([]);
        return;
      }
      fetch(
        `/api/fiscal/catalogo?tipo=productos&q=${encodeURIComponent(q)}`,
        { cache: "no-store" }
      )
        .then((r) => r.json())
        .then((d: { products?: CatalogProduct[] }) =>
          setProductResults(d.products ?? [])
        )
        .catch(() => {});
    }, q.length < 2 ? 0 : 220);
    return () => window.clearTimeout(timer);
  }, [productQuery]);

  function handleImportNote(note: PendingDeliveryNoteForFiscalDto) {
    let rateScaled: bigint;
    try {
      rateScaled = parseDecimalToScaled(tasaBcv, 8);
      if (rateScaled <= 0n) throw new Error();
    } catch {
      notify.error("Indica una tasa BCV válida antes de importar una Nota de Entrega.");
      return;
    }

    setTipoDocumento("FACTURA");
    setNotaEntregaId(note.id);
    setNotaEntregaNumero(note.noteNumber);
    setClienteId(note.clienteId);
    setClienteNombre(note.clienteNombre);
    setClienteRif(note.clienteRif);
    setClienteDomicilioFiscal(note.clienteDomicilioFiscal);
    setClienteTelefono(note.clienteTelefono);
    setCondicionPago(note.condicionPagoSugerida);
    if (note.dueDate) {
      setFechaVencimiento(note.dueDate);
    }

    // Convierte estrictamente el precio USD referencial a Bs. (nunca Div.$ efectivo)
    setLines(
      note.items.map((it) => {
        const bsCents = convertRefUsdToBsCents(it.precioRefUsd, rateScaled);
        return {
          uid: makeUid(),
          productoId: it.productoId,
          codigo: "",
          descripcion: it.descripcion,
          cantidad: String(it.cantidad),
          precioBs: centsToDecimalString(bsCents),
          tipoImpuesto: it.tipoImpuesto,
        };
      })
    );

    setShowNotesPicker(false);
    notify.success(`Nota de Entrega N° ${note.noteNumber} importada con precio referencial BCV.`);
  }

  function handleSelectClient(c: CatalogClient) {
    setClienteId(c.id);
    setClienteNombre(c.name);
    setClienteRif(c.rif);
    setClienteDomicilioFiscal(c.domicilioFiscal ?? c.address ?? "");
    setClienteTelefono(c.phone ?? "");
    setClientQuery("");
    setClientResults([]);
  }

  function handleAddCatalogProduct(p: CatalogProduct) {
    let precioBs = "0.00";
    try {
      const rateScaled = parseDecimalToScaled(tasaBcv, 8);
      if (rateScaled > 0n) {
        precioBs = centsToDecimalString(
          convertRefUsdToBsCents(p.priceReferencial, rateScaled)
        );
      }
    } catch {
      notify.warning("Verifica la tasa BCV para convertir el precio del producto.");
    }

    setLines((prev) => [
      ...prev,
      {
        uid: makeUid(),
        productoId: p.id,
        codigo: "",
        descripcion: p.description,
        cantidad: "1",
        precioBs,
        tipoImpuesto: p.tipoImpuesto,
      },
    ]);
    setProductQuery("");
    setProductResults([]);
  }

  function handleAddBlankLine() {
    setLines((prev) => [
      ...prev,
      {
        uid: makeUid(),
        productoId: null,
        codigo: "",
        descripcion: "",
        cantidad: "1",
        precioBs: "",
        tipoImpuesto: "GRAVADO_16",
      },
    ]);
  }

  function updateLine(uid: string, patch: Partial<EditableLine>) {
    setLines((prev) =>
      prev.map((l) => (l.uid === uid ? { ...l, ...patch } : l))
    );
  }

  function removeLine(uid: string) {
    setLines((prev) => prev.filter((l) => l.uid !== uid));
  }

  async function handleSaveInlineDomicilio() {
    if (!clienteId || clienteDomicilioFiscal.trim().length < 5) return;
    setSavingDomicilio(true);
    try {
      const res = await fetch(`/api/fiscal/clientes/${clienteId}/domicilio`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domicilioFiscal: clienteDomicilioFiscal.trim() }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        notify.error(data?.error ?? "No se pudo guardar el domicilio fiscal.");
        return;
      }
      notify.success("Domicilio fiscal guardado en la ficha del cliente.");
    } catch {
      notify.error("Error de conexión al guardar el domicilio fiscal.");
    } finally {
      setSavingDomicilio(false);
    }
  }

  // Vista previa en tiempo real con el motor fiscal exacto
  const previewCalc = React.useMemo(() => {
    if (lines.length === 0 || !tasaBcv.trim()) return { calc: null, error: null };
    try {
      const calc = calculateFiscalDocument({
        items: lines.map((l) => ({
          productoId: l.productoId,
          codigo: l.codigo,
          descripcion: l.descripcion || "Ítem",
          cantidad: l.cantidad || "0",
          tipoImpuesto: l.tipoImpuesto,
          precioBs: l.precioBs || "0",
        })),
        tasaBcv,
        modoPrecioCatalogo: config.modoPrecioCatalogo,
        tipoContribuyente: config.tipoContribuyente,
        montoDivisasBs: montoDivisasBs || undefined,
      });
      return { calc, error: null };
    } catch (err) {
      return {
        calc: null,
        error: err instanceof Error ? err.message : "Revisa los montos.",
      };
    }
  }, [lines, tasaBcv, config.modoPrecioCatalogo, config.tipoContribuyente, montoDivisasBs]);

  const missingDomicilio = clienteDomicilioFiscal.trim().length < 5;
  const invalidRif = !isValidVenezuelanRif(clienteRif);

  const nextDocNumberPreview = React.useMemo(() => {
    const seq =
      tipoDocumento === "FACTURA"
        ? config.proximoNumeroFactura
        : tipoDocumento === "NOTA_CREDITO"
          ? config.proximoNumeroNotaCredito
          : config.proximoNumeroNotaDebito;
    return formatCorrelativo(
      seq,
      config.digitosCorrelativo,
      tipoDocumento === "FACTURA" ? config.serieFactura : ""
    );
  }, [tipoDocumento, config]);

  const nextControlPreview = React.useMemo(
    () =>
      formatNumeroControl(
        config.proximoNumeroControl,
        config.digitosControl,
        config.prefijoControl
      ),
    [config]
  );

  function handleOpenConfirm() {
    if (clienteNombre.trim().length < 2) {
      notify.error("Indica la razón social o nombre del cliente.");
      return;
    }
    if (invalidRif) {
      notify.error(
        "RIF o Cédula inválido. Formato venezolano esperado: J-50435652-2 o V-12345678."
      );
      return;
    }
    if (missingDomicilio) {
      notify.error(
        "El Domicilio Fiscal del cliente es obligatorio para emitir documentos fiscales."
      );
      return;
    }
    if (clienteTelefono.trim().length < 7) {
      notify.error("El teléfono del cliente es obligatorio.");
      return;
    }
    if (!previewCalc.calc) {
      notify.error(previewCalc.error ?? "Completa al menos un ítem válido.");
      return;
    }

    setNumeroDocInput(nextDocNumberPreview);
    setNumeroControlInput(nextControlPreview);
    setConfirmOpen(true);
  }

  async function handleConfirmEmit() {
    if (emitting) return;
    setEmitting(true);
    try {
      const res = await fetch("/api/fiscal/documentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipoDocumento,
          numeroDocumento: numeroDocInput.trim(),
          numeroControl: numeroControlInput.trim(),
          condicionPago,
          fechaVencimiento: condicionPago === "CREDITO" ? fechaVencimiento : null,
          tasaBcv,
          fechaTasaBcv,
          clienteId,
          clienteNombre: clienteNombre.trim(),
          clienteRif: normalizeRifFiscal(clienteRif),
          clienteDomicilioFiscal: clienteDomicilioFiscal.trim(),
          clienteTelefono: clienteTelefono.trim(),
          notaEntregaId: tipoDocumento === "FACTURA" ? notaEntregaId : null,
          facturaAfectadaId: derivedFrom?.factura.id ?? null,
          montoDivisasBs:
            config.tipoContribuyente === "ESPECIAL" && montoDivisasBs.trim()
              ? montoDivisasBs.trim()
              : null,
          observaciones: observaciones.trim() || null,
          items: lines.map((l) => ({
            productoId: l.productoId,
            codigo: l.codigo.trim() || null,
            descripcion: l.descripcion.trim(),
            cantidad: l.cantidad,
            tipoImpuesto: l.tipoImpuesto,
            precioBs: l.precioBs,
          })),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        documento?: FacturaFiscalDetailDto;
        error?: string;
      } | null;

      if (!res.ok || !data?.documento) {
        notify.error(data?.error ?? "No se pudo emitir el documento fiscal.");
        return;
      }

      setConfirmOpen(false);
      notify.success(
        `${TIPO_DOCUMENTO_LABELS[data.documento.tipoDocumento]} N° ${data.documento.numeroDocumento} emitida correctamente.`
      );
      onEmitted(data.documento);
    } catch {
      notify.error("Error de conexión al emitir el documento fiscal.");
    } finally {
      setEmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Encabezado contextual si es NC/ND o atajo de importación de Nota de Entrega */}
      {derivedFrom ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ps-radius-lg)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)] p-3.5 text-xs text-[var(--ps-teal-800)]">
          <div>
            <strong>
              Emitiendo {TIPO_DOCUMENTO_LABELS[derivedFrom.tipo]}
            </strong>{" "}
            afectando la <strong>Factura N° {derivedFrom.factura.numeroDocumento}</strong>{" "}
            (Control {derivedFrom.factura.numeroControl}).
          </div>
          {onCancelDerived && (
            <Button size="sm" variant="outline" onClick={onCancelDerived}>
              Cambiar a nueva Factura
            </Button>
          )}
        </div>
      ) : (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--ps-text)]">
                Importar desde Nota de Entrega (opcional)
              </h3>
              <p className="text-xs text-[var(--ps-text-secondary)]">
                Lee cliente e ítems usando el precio oficial referencial a tasa
                BCV (nunca el precio en divisas efectivo). No modifica la Nota
                de Entrega original.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {notaEntregaNumero && (
                <Badge variant="info">
                  Vinculada a Nota N° {notaEntregaNumero}
                </Badge>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowNotesPicker((v) => !v)}
              >
                <FileDown className="h-4 w-4" aria-hidden="true" />
                <span>
                  {showNotesPicker
                    ? "Ocultar notas"
                    : "Importar desde Nota de Entrega"}
                </span>
              </Button>
            </div>
          </div>

          {showNotesPicker && (
            <div className="mt-3 space-y-2 border-t border-[var(--ps-border)] pt-3">
              <Input
                placeholder="Buscar Nota de Entrega por número, cliente o RIF…"
                leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
                value={noteQuery}
                onChange={(e) => setNoteQuery(e.target.value)}
              />
              {loadingNotes ? (
                <p className="text-xs text-[var(--ps-text-secondary)]">
                  Buscando notas sin factura activa…
                </p>
              ) : pendingNotes.length === 0 ? (
                <p className="text-xs text-[var(--ps-text-secondary)]">
                  No hay Notas de Entrega pendientes por facturar.
                </p>
              ) : (
                <div className="max-h-56 divide-y divide-[var(--ps-border)] overflow-y-auto rounded-[var(--ps-radius-md)] border border-[var(--ps-border)]">
                  {pendingNotes.map((n) => (
                    <div
                      key={n.id}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 text-xs hover:bg-[var(--ps-surface-subtle)]"
                    >
                      <div>
                        <p className="font-semibold text-[var(--ps-text)] ps-tabular">
                          Nota N° {n.noteNumber} · {n.clienteNombre}
                        </p>
                        <p className="text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                          RIF: {n.clienteRif || "Sin RIF"} · {n.items.length}{" "}
                          ítems · Ref. ${n.totalRef}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleImportNote(n)}
                      >
                        Importar
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* Grid principal: Datos del cliente + Condiciones */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="space-y-3 p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--ps-text)]">
              Datos Fiscales del Cliente (obligatorios SENIAT)
            </h3>
            {!derivedFrom && (
              <div className="relative w-full sm:w-64">
                <Input
                  placeholder="Buscar cliente registrado…"
                  leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                  value={clientQuery}
                  onChange={(e) => setClientQuery(e.target.value)}
                />
                {clientResults.length > 0 && (
                  <div className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white shadow-lg">
                    {clientResults.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectClient(c)}
                        className="block w-full border-b border-[var(--ps-border)] px-3 py-2 text-left text-xs hover:bg-[var(--ps-surface-subtle)]"
                      >
                        <p className="font-semibold text-[var(--ps-text)]">
                          {c.name}
                        </p>
                        <p className="text-[11px] text-[var(--ps-text-secondary)]">
                          {c.rif} · {c.domicilioFiscal || c.address || "Sin domicilio fiscal"}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Razón Social / Nombre Completo *"
              value={clienteNombre}
              onChange={(e) => setClienteNombre(e.target.value)}
            />
            <Input
              label="RIF o Cédula * (ej. J-50435652-2)"
              value={clienteRif}
              error={
                clienteRif.trim() && invalidRif
                  ? "Formato inválido. Usa [V/E/J/G/P]-12345678(-0)"
                  : undefined
              }
              onChange={(e) => setClienteRif(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label="Domicilio Fiscal * (obligatorio para emitir)"
                value={clienteDomicilioFiscal}
                error={
                  missingDomicilio
                    ? "Falta domicilio fiscal del cliente (mínimo 5 caracteres)."
                    : undefined
                }
                onChange={(e) => setClienteDomicilioFiscal(e.target.value)}
              />
            </div>
            <Input
              label="Teléfono *"
              value={clienteTelefono}
              onChange={(e) => setClienteTelefono(e.target.value)}
            />
          </div>

          {missingDomicilio && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ps-radius-sm)] border border-[var(--ps-warn-border)] bg-[var(--ps-warn-bg)] p-2.5 text-xs text-[var(--ps-warn-text)]">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                La emisión está bloqueada hasta completar el Domicilio Fiscal.
              </span>
              {clienteId && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={savingDomicilio}
                  disabled={clienteDomicilioFiscal.trim().length < 5}
                  onClick={() => void handleSaveInlineDomicilio()}
                >
                  Guardar en cliente
                </Button>
              )}
            </div>
          )}
          {!missingDomicilio && clienteId && (
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="ghost"
                loading={savingDomicilio}
                onClick={() => void handleSaveInlineDomicilio()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Guardar domicilio en ficha del cliente</span>
              </Button>
            </div>
          )}
        </Card>

        {/* Tasa BCV y Condición de Pago */}
        <Card className="space-y-3 p-4">
          <h3 className="text-sm font-bold text-[var(--ps-text)]">
            Condición y Tasa Oficial BCV
          </h3>
          <div className="rounded-[var(--ps-radius-sm)] bg-[var(--ps-surface-subtle)] p-2.5 text-xs text-[var(--ps-text-secondary)]">
            Modo catálogo:{" "}
            <strong className="text-[var(--ps-text)]">
              {config.modoPrecioCatalogo === "MAS_IVA"
                ? "Más IVA"
                : "IVA Incluido"}
            </strong>{" "}
            · Contribuyente:{" "}
            <strong className="text-[var(--ps-text)]">
              {config.tipoContribuyente}
            </strong>
          </div>

          <Input
            label={`Tasa BCV (Bs./USD · Fecha: ${fechaTasaBcv})`}
            value={tasaBcv}
            disabled={!canEditBcvRate}
            hint={
              !canEditBcvRate
                ? "Tasa oficial BCV vigente (solo el administrador puede modificarla)."
                : tasaManualEdited
                  ? "Advertencia: modificaste manualmente la tasa oficial BCV."
                  : "Tasa oficial activa del sistema."
            }
            onChange={(e) => {
              if (!canEditBcvRate) return;
              setTasaBcv(e.target.value);
              setTasaManualEdited(true);
            }}
          />

          <Select
            label="Condición de Pago"
            value={condicionPago}
            onChange={(e) =>
              setCondicionPago(e.target.value as CondicionPagoFiscal)
            }
            options={[
              { value: "CONTADO", label: "Contado" },
              { value: "CREDITO", label: "Crédito (10 días)" },
            ]}
          />

          {condicionPago === "CREDITO" && (
            <Input
              label="Fecha de Vencimiento"
              type="date"
              value={fechaVencimiento}
              onChange={(e) => setFechaVencimiento(e.target.value)}
            />
          )}

          {config.tipoContribuyente === "ESPECIAL" && (
            <Input
              label="Monto cobrado en divisas (Bs.) — IGTF 3%"
              placeholder="0.00"
              value={montoDivisasBs}
              hint="Solo si el cliente paga total o parcialmente en divisas."
              onChange={(e) => setMontoDivisasBs(e.target.value)}
            />
          )}
        </Card>
      </div>

      {/* Ítems del documento */}
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ps-text)]">
            Ítems del Documento (en Bolívares Bs.)
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64">
              <Input
                placeholder="Agregar producto del catálogo…"
                leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
              />
              {productResults.length > 0 && (
                <div className="absolute right-0 z-20 mt-1 max-h-56 w-80 overflow-y-auto rounded-[var(--ps-radius-md)] border border-[var(--ps-border)] bg-white shadow-lg">
                  {productResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAddCatalogProduct(p)}
                      className="block w-full border-b border-[var(--ps-border)] px-3 py-2 text-left text-xs hover:bg-[var(--ps-surface-subtle)]"
                    >
                      <p className="font-semibold text-[var(--ps-text)]">
                        {p.description}
                      </p>
                      <p className="text-[11px] text-[var(--ps-text-secondary)] ps-tabular">
                        {p.categoryName} · Ref. ${p.priceReferencial} ·{" "}
                        {TIPO_IMPUESTO_LABELS[p.tipoImpuesto]}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Button variant="outline" size="sm" onClick={handleAddBlankLine}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Línea manual</span>
            </Button>
          </div>
        </div>

        {lines.length === 0 ? (
          <div className="rounded-[var(--ps-radius-md)] border border-dashed border-[var(--ps-border)] p-6 text-center text-xs text-[var(--ps-text-secondary)]">
            Importa una Nota de Entrega o agrega productos del catálogo / líneas
            manuales.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--ps-border)] text-left text-[11px] font-semibold uppercase text-[var(--ps-text-secondary)]">
                  <th className="py-2 pr-2">Descripción</th>
                  <th className="w-24 py-2 pr-2">Cant.</th>
                  <th className="w-36 py-2 pr-2">
                    P. Unit. Bs. (
                    {config.modoPrecioCatalogo === "MAS_IVA"
                      ? "Base"
                      : "c/IVA"}
                    )
                  </th>
                  <th className="w-36 py-2 pr-2">Impuesto</th>
                  <th className="w-10 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ps-border)]">
                {lines.map((line) => (
                  <tr key={line.uid}>
                    <td className="py-2 pr-2">
                      <input
                        type="text"
                        value={line.descripcion}
                        placeholder="Descripción del bien o servicio"
                        onChange={(e) =>
                          updateLine(line.uid, { descripcion: e.target.value })
                        }
                        className="min-h-9 w-full rounded-[var(--ps-radius-sm)] border border-slate-200 px-2.5 text-xs"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={line.cantidad}
                        onChange={(e) =>
                          updateLine(line.uid, { cantidad: e.target.value })
                        }
                        className="min-h-9 w-full rounded-[var(--ps-radius-sm)] border border-slate-200 px-2 text-right text-xs ps-tabular"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={line.precioBs}
                        placeholder="0.00"
                        onChange={(e) =>
                          updateLine(line.uid, { precioBs: e.target.value })
                        }
                        className="min-h-9 w-full rounded-[var(--ps-radius-sm)] border border-slate-200 px-2 text-right text-xs ps-tabular"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <Select
                        aria-label="Tipo de impuesto"
                        className="min-h-9 text-xs"
                        value={line.tipoImpuesto}
                        onChange={(e) =>
                          updateLine(line.uid, {
                            tipoImpuesto: e.target.value as TipoImpuestoFiscal,
                          })
                        }
                        options={[
                          { value: "GRAVADO_16", label: "Gravado 16%" },
                          { value: "REDUCIDO_8", label: "Reducido 8%" },
                          { value: "EXENTO", label: "Exento (E)" },
                        ]}
                      />
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => removeLine(line.uid)}
                        aria-label="Quitar ítem"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--ps-danger-text)] hover:bg-[var(--ps-danger-bg)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Textarea
          label="Observaciones (opcional)"
          placeholder="Nota adicional para el documento fiscal…"
          rows={2}
          value={observaciones}
          onChange={(e) => setObservaciones(e.target.value)}
        />
      </Card>

      {/* Desglose Tributario en Tiempo Real + Botón Emitir */}
      <Card className="p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] p-3">
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                Monto Exento (E)
              </p>
              <p className="mt-1 text-sm font-semibold ps-tabular">
                {previewCalc.calc
                  ? `${formatCentsVe(previewCalc.calc.subtotalExentoBsCents)} Bs.`
                  : "0,00 Bs."}
              </p>
            </div>
            <div className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] p-3">
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                Base Imponible (16%)
              </p>
              <p className="mt-1 text-sm font-semibold ps-tabular">
                {previewCalc.calc
                  ? `${formatCentsVe(previewCalc.calc.baseImponible16BsCents)} Bs.`
                  : "0,00 Bs."}
              </p>
            </div>
            <div className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] p-3">
              <p className="text-[11px] text-[var(--ps-text-secondary)]">
                IVA (16%)
              </p>
              <p className="mt-1 text-sm font-semibold ps-tabular">
                {previewCalc.calc
                  ? `${formatCentsVe(previewCalc.calc.iva16BsCents)} Bs.`
                  : "0,00 Bs."}
              </p>
            </div>
            {previewCalc.calc && previewCalc.calc.igtf3BsCents > 0n && (
              <div className="rounded-[var(--ps-radius-md)] bg-[var(--ps-surface-subtle)] p-3">
                <p className="text-[11px] text-[var(--ps-text-secondary)]">
                  IGTF (3%)
                </p>
                <p className="mt-1 text-sm font-semibold ps-tabular">
                  {formatCentsVe(previewCalc.calc.igtf3BsCents)} Bs.
                </p>
              </div>
            )}
            <div className="rounded-[var(--ps-radius-md)] border border-[var(--ps-green-border)] bg-[var(--ps-green-soft)] p-3">
              <p className="text-[11px] font-medium text-[var(--ps-green-800)]">
                TOTAL A PAGAR (Bs.)
              </p>
              <p className="mt-1 text-base font-bold text-[var(--ps-green-800)] ps-tabular">
                {previewCalc.calc
                  ? `${formatCentsVe(previewCalc.calc.totalBsCents)} Bs.`
                  : "0,00 Bs."}
              </p>
              {previewCalc.calc && (
                <p className="text-[11px] text-[var(--ps-green-800)] ps-tabular">
                  Equiv. BCV: USD{" "}
                  {formatCentsVe(previewCalc.calc.totalRefUsdBcvCents)}
                </p>
              )}
            </div>
          </div>

          <Button
            variant="primary"
            size="lg"
            disabled={!previewCalc.calc || missingDomicilio || invalidRif}
            onClick={handleOpenConfirm}
          >
            Revisar y emitir {TIPO_DOCUMENTO_LABELS[tipoDocumento]}
          </Button>
        </div>
        {previewCalc.error && (
          <p className="mt-2 text-xs text-[var(--ps-danger-text)]">
            {previewCalc.error}
          </p>
        )}
      </Card>

      {/* Modal Obligatorio de Confirmación Pre-Emisión (Anti-Descuadre de Papel) */}
      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!emitting) setConfirmOpen(false);
        }}
        title={`Confirmar emisión de ${TIPO_DOCUMENTO_LABELS[tipoDocumento]}`}
        description="Una vez emitida, la factura es 100% inmutable y nunca podrá editarse ni eliminarse."
        size="md"
        footer={
          <div className="w-full space-y-2">
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={emitting}
                onClick={() => setConfirmOpen(false)}
              >
                Revisar de nuevo
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={emitting}
                loadingText="Emitiendo documento…"
                disabled={!numeroDocInput.trim() || !numeroControlInput.trim()}
                onClick={() => void handleConfirmEmit()}
              >
                Emitir y ver Copia Digital
              </Button>
            </div>
            <p className="text-[10.5px] text-[var(--ps-text-secondary)]">
              Módulo de cálculo y control administrativo; no sustituye medios
              autorizados por el SENIAT. La emisión fiscal original es
              responsabilidad del contribuyente.
            </p>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-[var(--ps-radius-sm)] border border-[var(--ps-teal-border)] bg-[var(--ps-teal-soft)]/50 p-3 text-[var(--ps-teal-800)]">
            Confirma o escribe el <strong>N° de Factura / Documento</strong> y{" "}
            <strong>N° de Control</strong> exactos del talonario físico
            autorizado donde emitirás el original.
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label={`N° de ${TIPO_DOCUMENTO_LABELS[tipoDocumento]} *`}
              value={numeroDocInput}
              onChange={(e) => setNumeroDocInput(e.target.value)}
            />
            <Input
              label="N° de Control *"
              value={numeroControlInput}
              onChange={(e) => setNumeroControlInput(e.target.value)}
            />
          </div>

          <div className="space-y-1 rounded-[var(--ps-radius-sm)] border border-[var(--ps-border)] p-3">
            <p>
              <strong>Cliente:</strong> {clienteNombre}
            </p>
            <p>
              <strong>RIF / C.I.:</strong>{" "}
              <span className="ps-tabular">{normalizeRifFiscal(clienteRif)}</span>
            </p>
            <p>
              <strong>Domicilio Fiscal:</strong> {clienteDomicilioFiscal}
            </p>
            <p>
              <strong>Condición:</strong>{" "}
              {condicionPago === "CONTADO"
                ? "Contado"
                : `Crédito (Vence: ${fechaVencimiento})`}
            </p>
            <p className="pt-1 text-sm font-bold text-[var(--ps-text)] ps-tabular">
              Total a pagar:{" "}
              {previewCalc.calc
                ? `${formatCentsVe(previewCalc.calc.totalBsCents)} Bs.`
                : "—"}{" "}
              (Equiv. BCV: USD{" "}
              {previewCalc.calc
                ? formatCentsVe(previewCalc.calc.totalRefUsdBcvCents)
                : "—"}
              )
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
