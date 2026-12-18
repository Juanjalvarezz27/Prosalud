// Servicios transaccionales del módulo independiente de Facturación Fiscal (SENIAT)

import { Prisma } from "../../generated/prisma/client.ts";
import { getActiveBcvRate } from "../bcv/service.ts";
import { getCaracasMonthRange, getCaracasDayEndUtc, getCaracasDayStartUtc, parseIsoDateString } from "../dates.ts";
import { formatCentsVe } from "../format.ts";
import { centsToDecimalString, parseDecimalToScaled } from "../money.ts";
import { prisma } from "../prisma.ts";
import {
  calculateFiscalDocument,
  type FiscalItemInput,
} from "./calculator.ts";
import { getFiscalEmissionProvider } from "./provider.ts";
import {
  DEFAULT_FISCAL_CONFIG,
  type ConfiguracionFiscalDto,
  type CondicionPagoFiscal,
  type EstadoDocumentoFiscal,
  type FacturaFiscalDetailDto,
  type FacturaFiscalSummaryDto,
  type ModoImpresionFiscal,
  type TipoDocumentoFiscal,
} from "./types.ts";
import {
  extractControlNumericSuffix,
  formatCorrelativo,
  formatNumeroControl,
  isValidCondicionPago,
  isValidFormatoPapel,
  isValidModoEmision,
  isValidModoPrecioCatalogo,
  isValidTipoContribuyente,
  isValidTipoDocumento,
  isValidTipoImpuesto,
  isValidVenezuelanRif,
  normalizeRifFiscal,
  validateFiscalClientData,
  validateMotivoAnulacionFiscal,
  validateNumeroControlInput,
} from "./validation.ts";

export class FiscalServiceError extends Error {
  readonly status: number;
  readonly field?: string;

  constructor(message: string, status = 400, field?: string) {
    super(message);
    this.name = "FiscalServiceError";
    this.status = status;
    this.field = field;
  }
}

export interface FiscalActor {
  id: string;
  name: string;
  role?: "ADMIN" | "TRABAJADOR";
}

function mapConfigRow(row: {
  id: string;
  razonSocial: string;
  rif: string;
  domicilioFiscal: string;
  telefono: string;
  tipoContribuyente: ConfiguracionFiscalDto["tipoContribuyente"];
  modoPrecioCatalogo: ConfiguracionFiscalDto["modoPrecioCatalogo"];
  serieFactura: string;
  proximoNumeroFactura: number;
  digitosCorrelativo: number;
  proximoNumeroNotaCredito: number;
  proximoNumeroNotaDebito: number;
  prefijoControl: string;
  proximoNumeroControl: number;
  digitosControl: number;
  modoEmisionActivo: ConfiguracionFiscalDto["modoEmisionActivo"];
  formatoPapel: ConfiguracionFiscalDto["formatoPapel"];
  anchoHojaMm: { toString(): string };
  altoHojaMm: { toString(): string };
  margenSuperiorMm: { toString(): string };
  margenInferiorMm: { toString(): string };
  margenIzquierdoMm: { toString(): string };
  margenDerechoMm: { toString(): string };
  tamanoFuentePt: { toString(): string };
}): ConfiguracionFiscalDto {
  return {
    id: row.id,
    razonSocial: row.razonSocial,
    rif: row.rif,
    domicilioFiscal: row.domicilioFiscal,
    telefono: row.telefono,
    tipoContribuyente: row.tipoContribuyente,
    modoPrecioCatalogo: row.modoPrecioCatalogo,
    serieFactura: row.serieFactura,
    proximoNumeroFactura: row.proximoNumeroFactura,
    digitosCorrelativo: row.digitosCorrelativo,
    proximoNumeroNotaCredito: row.proximoNumeroNotaCredito,
    proximoNumeroNotaDebito: row.proximoNumeroNotaDebito,
    prefijoControl: row.prefijoControl,
    proximoNumeroControl: row.proximoNumeroControl,
    digitosControl: row.digitosControl,
    modoEmisionActivo: row.modoEmisionActivo,
    formatoPapel: row.formatoPapel,
    anchoHojaMm: row.anchoHojaMm.toString(),
    altoHojaMm: row.altoHojaMm.toString(),
    margenSuperiorMm: row.margenSuperiorMm.toString(),
    margenInferiorMm: row.margenInferiorMm.toString(),
    margenIzquierdoMm: row.margenIzquierdoMm.toString(),
    margenDerechoMm: row.margenDerechoMm.toString(),
    tamanoFuentePt: row.tamanoFuentePt.toString(),
  };
}

// Garantiza la existencia del registro singleton de configuración fiscal
export async function ensureFiscalConfig(
  db: Pick<typeof prisma, "configuracionFiscal"> = prisma
): Promise<ConfiguracionFiscalDto> {
  const existing = await db.configuracionFiscal.findUnique({
    where: { id: DEFAULT_FISCAL_CONFIG.id },
  });
  if (existing) {
    return mapConfigRow(existing);
  }

  const created = await db.configuracionFiscal.upsert({
    where: { id: DEFAULT_FISCAL_CONFIG.id },
    update: {},
    create: {
      id: DEFAULT_FISCAL_CONFIG.id,
      razonSocial: DEFAULT_FISCAL_CONFIG.razonSocial,
      rif: DEFAULT_FISCAL_CONFIG.rif,
      domicilioFiscal: DEFAULT_FISCAL_CONFIG.domicilioFiscal,
      telefono: DEFAULT_FISCAL_CONFIG.telefono,
      tipoContribuyente: DEFAULT_FISCAL_CONFIG.tipoContribuyente,
      modoPrecioCatalogo: DEFAULT_FISCAL_CONFIG.modoPrecioCatalogo,
      serieFactura: DEFAULT_FISCAL_CONFIG.serieFactura,
      proximoNumeroFactura: DEFAULT_FISCAL_CONFIG.proximoNumeroFactura,
      digitosCorrelativo: DEFAULT_FISCAL_CONFIG.digitosCorrelativo,
      proximoNumeroNotaCredito: DEFAULT_FISCAL_CONFIG.proximoNumeroNotaCredito,
      proximoNumeroNotaDebito: DEFAULT_FISCAL_CONFIG.proximoNumeroNotaDebito,
      prefijoControl: DEFAULT_FISCAL_CONFIG.prefijoControl,
      proximoNumeroControl: DEFAULT_FISCAL_CONFIG.proximoNumeroControl,
      digitosControl: DEFAULT_FISCAL_CONFIG.digitosControl,
      modoEmisionActivo: DEFAULT_FISCAL_CONFIG.modoEmisionActivo,
      formatoPapel: DEFAULT_FISCAL_CONFIG.formatoPapel,
      anchoHojaMm: DEFAULT_FISCAL_CONFIG.anchoHojaMm,
      altoHojaMm: DEFAULT_FISCAL_CONFIG.altoHojaMm,
      margenSuperiorMm: DEFAULT_FISCAL_CONFIG.margenSuperiorMm,
      margenInferiorMm: DEFAULT_FISCAL_CONFIG.margenInferiorMm,
      margenIzquierdoMm: DEFAULT_FISCAL_CONFIG.margenIzquierdoMm,
      margenDerechoMm: DEFAULT_FISCAL_CONFIG.margenDerechoMm,
      tamanoFuentePt: DEFAULT_FISCAL_CONFIG.tamanoFuentePt,
    },
  });

  return mapConfigRow(created);
}

function parsePositiveDecimalParam(
  raw: unknown,
  label: string,
  min: number,
  max: number
): string {
  const num = Number(String(raw ?? "").trim().replace(",", "."));
  if (!Number.isFinite(num) || num < min || num > max) {
    throw new FiscalServiceError(
      `${label} debe estar entre ${min} y ${max}.`,
      400
    );
  }
  return num.toFixed(1);
}

function parsePositiveIntParam(
  raw: unknown,
  label: string,
  min: number,
  max: number
): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw new FiscalServiceError(
      `${label} debe ser un número entero entre ${min} y ${max}.`,
      400
    );
  }
  return num;
}

export async function updateFiscalConfig(
  input: Record<string, unknown>,
  actor: FiscalActor
): Promise<ConfiguracionFiscalDto> {
  const current = await ensureFiscalConfig();

  const razonSocial =
    typeof input.razonSocial === "string"
      ? input.razonSocial.trim()
      : current.razonSocial;
  if (razonSocial.length < 2 || razonSocial.length > 180) {
    throw new FiscalServiceError(
      "La razón social del emisor es obligatoria (2 a 180 caracteres).",
      400,
      "razonSocial"
    );
  }

  const rif = normalizeRifFiscal(
    typeof input.rif === "string" ? input.rif : current.rif
  );
  if (!isValidVenezuelanRif(rif)) {
    throw new FiscalServiceError(
      "El RIF del emisor no tiene un formato venezolano válido.",
      400,
      "rif"
    );
  }

  const domicilioFiscal =
    typeof input.domicilioFiscal === "string"
      ? input.domicilioFiscal.trim()
      : current.domicilioFiscal;
  if (domicilioFiscal.length < 5 || domicilioFiscal.length > 350) {
    throw new FiscalServiceError(
      "El domicilio fiscal del emisor es obligatorio (5 a 350 caracteres).",
      400,
      "domicilioFiscal"
    );
  }

  const telefono =
    typeof input.telefono === "string"
      ? input.telefono.trim()
      : current.telefono;
  if (telefono.length < 7 || telefono.length > 40) {
    throw new FiscalServiceError(
      "El teléfono del emisor es obligatorio (7 a 40 caracteres).",
      400,
      "telefono"
    );
  }

  const tipoContribuyente =
    input.tipoContribuyente !== undefined
      ? input.tipoContribuyente
      : current.tipoContribuyente;
  if (!isValidTipoContribuyente(tipoContribuyente)) {
    throw new FiscalServiceError("Tipo de contribuyente inválido.", 400);
  }

  const modoPrecioCatalogo =
    input.modoPrecioCatalogo !== undefined
      ? input.modoPrecioCatalogo
      : current.modoPrecioCatalogo;
  if (!isValidModoPrecioCatalogo(modoPrecioCatalogo)) {
    throw new FiscalServiceError("Modo de precio de catálogo inválido.", 400);
  }

  const modoEmisionActivo =
    input.modoEmisionActivo !== undefined
      ? input.modoEmisionActivo
      : current.modoEmisionActivo;
  if (!isValidModoEmision(modoEmisionActivo)) {
    throw new FiscalServiceError("Modo de emisión fiscal inválido.", 400);
  }

  const formatoPapel =
    input.formatoPapel !== undefined ? input.formatoPapel : current.formatoPapel;
  if (!isValidFormatoPapel(formatoPapel)) {
    throw new FiscalServiceError("Formato de papel inválido.", 400);
  }

  const serieFactura =
    typeof input.serieFactura === "string"
      ? input.serieFactura.trim().toUpperCase().slice(0, 20)
      : current.serieFactura;
  const prefijoControl =
    typeof input.prefijoControl === "string"
      ? input.prefijoControl.trim().toUpperCase().slice(0, 20)
      : current.prefijoControl;

  const proximoNumeroFactura = parsePositiveIntParam(
    input.proximoNumeroFactura ?? current.proximoNumeroFactura,
    "Próximo número de factura",
    1,
    999_999_999
  );
  const digitosCorrelativo = parsePositiveIntParam(
    input.digitosCorrelativo ?? current.digitosCorrelativo,
    "Dígitos de correlativo",
    4,
    12
  );
  const proximoNumeroNotaCredito = parsePositiveIntParam(
    input.proximoNumeroNotaCredito ?? current.proximoNumeroNotaCredito,
    "Próximo número de nota de crédito",
    1,
    999_999_999
  );
  const proximoNumeroNotaDebito = parsePositiveIntParam(
    input.proximoNumeroNotaDebito ?? current.proximoNumeroNotaDebito,
    "Próximo número de nota de débito",
    1,
    999_999_999
  );
  const proximoNumeroControl = parsePositiveIntParam(
    input.proximoNumeroControl ?? current.proximoNumeroControl,
    "Próximo número de control",
    1,
    999_999_999
  );
  const digitosControl = parsePositiveIntParam(
    input.digitosControl ?? current.digitosControl,
    "Dígitos de control",
    4,
    12
  );

  const anchoHojaMm = parsePositiveDecimalParam(
    input.anchoHojaMm ?? current.anchoHojaMm,
    "Ancho de hoja (mm)",
    80,
    400
  );
  const altoHojaMm = parsePositiveDecimalParam(
    input.altoHojaMm ?? current.altoHojaMm,
    "Alto de hoja (mm)",
    80,
    500
  );
  const margenSuperiorMm = parsePositiveDecimalParam(
    input.margenSuperiorMm ?? current.margenSuperiorMm,
    "Margen superior (mm)",
    0,
    150
  );
  const margenInferiorMm = parsePositiveDecimalParam(
    input.margenInferiorMm ?? current.margenInferiorMm,
    "Margen inferior (mm)",
    0,
    150
  );
  const margenIzquierdoMm = parsePositiveDecimalParam(
    input.margenIzquierdoMm ?? current.margenIzquierdoMm,
    "Margen izquierdo (mm)",
    0,
    80
  );
  const margenDerechoMm = parsePositiveDecimalParam(
    input.margenDerechoMm ?? current.margenDerechoMm,
    "Margen derecho (mm)",
    0,
    80
  );
  const tamanoFuentePt = parsePositiveDecimalParam(
    input.tamanoFuentePt ?? current.tamanoFuentePt,
    "Tamaño de fuente (pt)",
    6,
    16
  );

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.configuracionFiscal.update({
      where: { id: DEFAULT_FISCAL_CONFIG.id },
      data: {
        razonSocial,
        rif,
        domicilioFiscal,
        telefono,
        tipoContribuyente,
        modoPrecioCatalogo,
        serieFactura,
        proximoNumeroFactura,
        digitosCorrelativo,
        proximoNumeroNotaCredito,
        proximoNumeroNotaDebito,
        prefijoControl,
        proximoNumeroControl,
        digitosControl,
        modoEmisionActivo,
        formatoPapel,
        anchoHojaMm,
        altoHojaMm,
        margenSuperiorMm,
        margenInferiorMm,
        margenIzquierdoMm,
        margenDerechoMm,
        tamanoFuentePt,
      },
    });

    await tx.auditoriaFiscal.create({
      data: {
        facturaId: null,
        accion: "CAMBIO_CONFIG",
        usuarioNombre: actor.name,
        detalleJson: {
          tipoContribuyente,
          modoPrecioCatalogo,
          modoEmisionActivo,
          formatoPapel,
          proximoNumeroFactura,
          proximoNumeroControl,
        },
      },
    });

    return row;
  });

  return mapConfigRow(updated);
}

export interface EmitFiscalDocumentInput {
  tipoDocumento?: unknown;
  numeroDocumento?: unknown;
  numeroControl?: unknown;
  condicionPago?: unknown;
  fechaVencimiento?: unknown;
  tasaBcv?: unknown;
  fechaTasaBcv?: unknown;
  clienteId?: unknown;
  clienteNombre?: unknown;
  clienteRif?: unknown;
  clienteDomicilioFiscal?: unknown;
  clienteTelefono?: unknown;
  notaEntregaId?: unknown;
  facturaAfectadaId?: unknown;
  montoDivisasBs?: unknown;
  observaciones?: unknown;
  items?: unknown;
}

// Emite Factura, Nota de Crédito o Nota de Débito en transacción atómica inmutable
export async function emitFiscalDocument(
  input: EmitFiscalDocumentInput,
  actor: FiscalActor
): Promise<FacturaFiscalDetailDto> {
  const tipoDocumento: TipoDocumentoFiscal = isValidTipoDocumento(
    input.tipoDocumento
  )
    ? input.tipoDocumento
    : "FACTURA";

  const condicionPago: CondicionPagoFiscal = isValidCondicionPago(
    input.condicionPago
  )
    ? input.condicionPago
    : "CONTADO";

  let fechaVencimiento: Date | null = null;
  if (condicionPago === "CREDITO") {
    const rawVenc =
      typeof input.fechaVencimiento === "string"
        ? input.fechaVencimiento.trim()
        : "";
    if (!rawVenc) {
      throw new FiscalServiceError(
        "La fecha de vencimiento es obligatoria cuando la condición de pago es Crédito.",
        400,
        "fechaVencimiento"
      );
    }
    try {
      fechaVencimiento = /^\d{4}-\d{2}-\d{2}$/.test(rawVenc)
        ? getCaracasDayEndUtc(rawVenc)
        : new Date(rawVenc);
      if (Number.isNaN(fechaVencimiento.getTime())) {
        throw new Error("Invalid");
      }
    } catch {
      throw new FiscalServiceError(
        "La fecha de vencimiento no tiene un formato válido (YYYY-MM-DD).",
        400,
        "fechaVencimiento"
      );
    }
  }

  const clientCheck = validateFiscalClientData({
    clienteNombre: input.clienteNombre,
    clienteRif: input.clienteRif,
    clienteDomicilioFiscal: input.clienteDomicilioFiscal,
    clienteTelefono: input.clienteTelefono,
  });
  if (!clientCheck.ok) {
    throw new FiscalServiceError(clientCheck.error, 400, clientCheck.field);
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new FiscalServiceError(
      "Debes agregar al menos un ítem para emitir el documento fiscal.",
      400,
      "items"
    );
  }

  if (input.items.length > 100) {
    throw new FiscalServiceError(
      "El documento fiscal admite máximo 100 líneas.",
      400,
      "items"
    );
  }

  const parsedItems: FiscalItemInput[] = input.items.map((raw, idx) => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    if (!isValidTipoImpuesto(obj.tipoImpuesto)) {
      throw new FiscalServiceError(
        `El ítem #${idx + 1} tiene un tipo de impuesto inválido.`,
        400,
        "items"
      );
    }
    return {
      productoId:
        typeof obj.productoId === "string" && obj.productoId.trim()
          ? obj.productoId.trim()
          : null,
      codigo:
        typeof obj.codigo === "string" && obj.codigo.trim()
          ? obj.codigo.trim().slice(0, 50)
          : null,
      descripcion:
        typeof obj.descripcion === "string"
          ? obj.descripcion.trim().slice(0, 300)
          : "",
      cantidad: obj.cantidad as string | number,
      tipoImpuesto: obj.tipoImpuesto,
      precioBs: obj.precioBs as string | number | null | undefined,
      precioRefUsd: obj.precioRefUsd as string | number | null | undefined,
    };
  });

  // Solo ADMIN puede fijar manualmente la tasa BCV; trabajadores usan estrictamente la tasa oficial vigente (R12)
  let effectiveTasaRaw: string | number;
  let fechaTasaBcv: Date;

  if (actor.role === "TRABAJADOR") {
    const activeBcv = await getActiveBcvRate();
    if (!activeBcv) {
      throw new FiscalServiceError(
        "No hay una tasa BCV oficial vigente registrada en el sistema. Solicita al administrador actualizarla.",
        400,
        "tasaBcv"
      );
    }
    effectiveTasaRaw = activeBcv.rate.value;
    fechaTasaBcv = getCaracasDayStartUtc(activeBcv.rate.effectiveDate);
  } else {
    const rawTasa = input.tasaBcv;
    if (
      rawTasa === undefined ||
      rawTasa === null ||
      String(rawTasa).trim() === ""
    ) {
      throw new FiscalServiceError(
        "La tasa oficial BCV es obligatoria para emitir el documento fiscal.",
        400,
        "tasaBcv"
      );
    }
    effectiveTasaRaw = rawTasa as string | number;

    const rawFechaTasa =
      typeof input.fechaTasaBcv === "string" ? input.fechaTasaBcv.trim() : "";
    if (rawFechaTasa) {
      try {
        fechaTasaBcv = /^\d{4}-\d{2}-\d{2}$/.test(rawFechaTasa)
          ? getCaracasDayStartUtc(rawFechaTasa)
          : new Date(rawFechaTasa);
        if (Number.isNaN(fechaTasaBcv.getTime())) {
          throw new Error("Invalid");
        }
      } catch {
        throw new FiscalServiceError(
          "La fecha de la tasa BCV no es válida.",
          400,
          "fechaTasaBcv"
        );
      }
    } else {
      fechaTasaBcv = new Date();
    }
  }

  const notaEntregaId =
    typeof input.notaEntregaId === "string" && input.notaEntregaId.trim()
      ? input.notaEntregaId.trim()
      : null;
  const facturaAfectadaId =
    typeof input.facturaAfectadaId === "string" && input.facturaAfectadaId.trim()
      ? input.facturaAfectadaId.trim()
      : null;
  const clienteId =
    typeof input.clienteId === "string" && input.clienteId.trim()
      ? input.clienteId.trim()
      : null;
  const observaciones =
    typeof input.observaciones === "string" && input.observaciones.trim()
      ? input.observaciones.trim().slice(0, 500)
      : null;

  if (
    (tipoDocumento === "NOTA_CREDITO" || tipoDocumento === "NOTA_DEBITO") &&
    !facturaAfectadaId
  ) {
    throw new FiscalServiceError(
      "Las Notas de Crédito y Débito deben referenciar obligatoriamente una Factura Fiscal emitida.",
      400,
      "facturaAfectadaId"
    );
  }

  if (tipoDocumento === "FACTURA" && facturaAfectadaId) {
    throw new FiscalServiceError(
      "Una Factura no puede tener factura afectada.",
      400,
      "facturaAfectadaId"
    );
  }

  try {
    const createdId = await prisma.$transaction(async (tx) => {
      // Lock exclusivo para garantizar correlativos y N° de Control sin colisiones ni huecos
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('prosalud_fiscal_emission'))`;

      const config = await ensureFiscalConfig(tx);

      // Cálculo fiscal puro y verificación de integridad antes de reservar correlativo
      let calculo;
      try {
        calculo = calculateFiscalDocument({
          items: parsedItems,
          tasaBcv: effectiveTasaRaw,
          modoPrecioCatalogo: config.modoPrecioCatalogo,
          tipoContribuyente: config.tipoContribuyente,
          montoDivisasBs: input.montoDivisasBs as string | number | null | undefined,
        });
      } catch (err) {
        throw new FiscalServiceError(
          err instanceof Error ? err.message : "Error en el cálculo fiscal.",
          400
        );
      }

      // Validar Nota de Entrega vinculada si aplica (solo bloquea si existe FACTURA activa)
      if (notaEntregaId && tipoDocumento === "FACTURA") {
        const note = await tx.deliveryNote.findUnique({
          where: { id: notaEntregaId },
          select: { id: true, status: true },
        });
        if (!note) {
          throw new FiscalServiceError(
            "La Nota de Entrega seleccionada no existe.",
            404,
            "notaEntregaId"
          );
        }
        if (note.status === "VOIDED") {
          throw new FiscalServiceError(
            "No se puede facturar una Nota de Entrega anulada.",
            400,
            "notaEntregaId"
          );
        }
        const activeExisting = await tx.facturaFiscal.findFirst({
          where: {
            notaEntregaId,
            tipoDocumento: "FACTURA",
            estado: "EMITIDA",
          },
          select: { numeroDocumento: true },
        });
        if (activeExisting) {
          throw new FiscalServiceError(
            `Esta Nota de Entrega ya posee una factura activa (${activeExisting.numeroDocumento}). Anúlala primero si necesitas refacturar.`,
            409,
            "notaEntregaId"
          );
        }
      }

      // Validar factura afectada para NC/ND
      let facturaAfectadaSnap: {
        numeroDocumento: string;
        numeroControl: string;
        fechaEmisionIso: string;
      } | null = null;

      if (facturaAfectadaId) {
        const affected = await tx.facturaFiscal.findUnique({
          where: { id: facturaAfectadaId },
          select: {
            id: true,
            tipoDocumento: true,
            estado: true,
            numeroDocumento: true,
            numeroControl: true,
            fechaEmision: true,
            totalAntesIgtfBs: true,
          },
        });
        if (!affected || affected.tipoDocumento !== "FACTURA") {
          throw new FiscalServiceError(
            "La factura afectada seleccionada no existe o no es una Factura.",
            404,
            "facturaAfectadaId"
          );
        }
        if (affected.estado === "ANULADA") {
          throw new FiscalServiceError(
            "No se puede emitir una Nota de Crédito/Débito sobre una factura anulada.",
            400,
            "facturaAfectadaId"
          );
        }

        // Tope contable: la suma de Notas de Crédito activas no puede exceder el total de la factura original
        if (tipoDocumento === "NOTA_CREDITO") {
          const existingCredits = await tx.facturaFiscal.findMany({
            where: {
              facturaAfectadaId,
              tipoDocumento: "NOTA_CREDITO",
              estado: "EMITIDA",
            },
            select: { totalAntesIgtfBs: true },
          });
          const affectedTotalCents = parseDecimalToScaled(
            affected.totalAntesIgtfBs.toString(),
            2
          );
          let alreadyCreditedCents = 0n;
          for (const nc of existingCredits) {
            alreadyCreditedCents += parseDecimalToScaled(
              nc.totalAntesIgtfBs.toString(),
              2
            );
          }
          const remainingCreditCents = affectedTotalCents - alreadyCreditedCents;
          if (calculo.totalAntesIgtfBsCents > remainingCreditCents) {
            throw new FiscalServiceError(
              `La Nota de Crédito (${formatCentsVe(calculo.totalAntesIgtfBsCents)} Bs.) excede el saldo acreditable disponible de la Factura N° ${affected.numeroDocumento} (${formatCentsVe(remainingCreditCents > 0n ? remainingCreditCents : 0n)} Bs.).`,
              400,
              "items"
            );
          }
        }

        facturaAfectadaSnap = {
          numeroDocumento: affected.numeroDocumento,
          numeroControl: affected.numeroControl,
          fechaEmisionIso: affected.fechaEmision.toISOString(),
        };
      }

      // Resolver correlativo del tipo de documento (sugerido o ingresado del talonario físico)
      let nextSeqNumber: number;
      if (tipoDocumento === "FACTURA") {
        nextSeqNumber = config.proximoNumeroFactura;
      } else if (tipoDocumento === "NOTA_CREDITO") {
        nextSeqNumber = config.proximoNumeroNotaCredito;
      } else {
        nextSeqNumber = config.proximoNumeroNotaDebito;
      }

      const seriePrefix = tipoDocumento === "FACTURA" ? config.serieFactura : "";
      const defaultNumeroDocumento = formatCorrelativo(
        nextSeqNumber,
        config.digitosCorrelativo,
        seriePrefix
      );

      const rawDocNum =
        typeof input.numeroDocumento === "string" && input.numeroDocumento.trim()
          ? input.numeroDocumento.trim().toUpperCase()
          : defaultNumeroDocumento;

      if (rawDocNum.length < 1 || rawDocNum.length > 40 || !/^[A-Z0-9-]+$/i.test(rawDocNum)) {
        throw new FiscalServiceError(
          "El N° de Documento solo admite letras, dígitos y guiones (1 a 40 caracteres).",
          400,
          "numeroDocumento"
        );
      }

      const numeroDocumento = rawDocNum;
      const duplicateDoc = await tx.facturaFiscal.findUnique({
        where: {
          tipoDocumento_numeroDocumento: {
            tipoDocumento,
            numeroDocumento,
          },
        },
        select: { id: true, numeroControl: true },
      });
      if (duplicateDoc) {
        throw new FiscalServiceError(
          `El N° de Documento ${numeroDocumento} ya fue registrado anteriormente (Control ${duplicateDoc.numeroControl}).`,
          400,
          "numeroDocumento"
        );
      }

      // Resolver N° de Control solicitado o sugerido
      const defaultControl = formatNumeroControl(
        config.proximoNumeroControl,
        config.digitosControl,
        config.prefijoControl
      );
      const rawControl =
        typeof input.numeroControl === "string" && input.numeroControl.trim()
          ? input.numeroControl.trim()
          : defaultControl;

      const controlValidation = validateNumeroControlInput(rawControl);
      if (!controlValidation.ok) {
        throw new FiscalServiceError(
          controlValidation.error,
          400,
          "numeroControl"
        );
      }

      const duplicateControl = await tx.facturaFiscal.findUnique({
        where: { numeroControl: controlValidation.numeroControl },
        select: { id: true, numeroDocumento: true },
      });
      if (duplicateControl) {
        throw new FiscalServiceError(
          `El N° de Control ${controlValidation.numeroControl} ya fue utilizado en el documento ${duplicateControl.numeroDocumento}.`,
          400,
          "numeroControl"
        );
      }

      const fechaEmision = new Date();
      const provider = getFiscalEmissionProvider(config.modoEmisionActivo);
      const emission = await provider.emitir({
        tipoDocumento,
        numeroDocumento,
        numeroControlSolicitado: controlValidation.numeroControl,
        fechaEmisionIso: fechaEmision.toISOString(),
        condicionPago,
        fechaVencimientoIso: fechaVencimiento
          ? fechaVencimiento.toISOString()
          : null,
        tasaBcv: calculo.tasaBcv4,
        fechaTasaBcvIso: fechaTasaBcv.toISOString(),
        emisor: {
          razonSocial: config.razonSocial,
          rif: config.rif,
          domicilioFiscal: config.domicilioFiscal,
          telefono: config.telefono,
        },
        cliente: {
          nombre: clientCheck.clienteNombre,
          rif: clientCheck.clienteRif,
          domicilioFiscal: clientCheck.clienteDomicilioFiscal,
          telefono: clientCheck.clienteTelefono,
        },
        facturaAfectada: facturaAfectadaSnap,
        calculo,
      });

      const created = await tx.facturaFiscal.create({
        data: {
          tipoDocumento,
          numeroDocumento,
          numeroControl: emission.numeroControlAsignado,
          estado: "EMITIDA",
          fechaEmision,
          condicionPago,
          fechaVencimiento,
          tasaBcv: calculo.tasaBcv4,
          fechaTasaBcv,
          modoEmision: emission.modoEmision,
          clienteId,
          notaEntregaId: tipoDocumento === "FACTURA" ? notaEntregaId : null,
          facturaAfectadaId,
          emisorRazonSocial: config.razonSocial,
          emisorRif: config.rif,
          emisorDomicilioFiscal: config.domicilioFiscal,
          emisorTelefono: config.telefono,
          clienteNombre: clientCheck.clienteNombre,
          clienteRif: clientCheck.clienteRif,
          clienteDomicilioFiscal: clientCheck.clienteDomicilioFiscal,
          clienteTelefono: clientCheck.clienteTelefono,
          subtotalExentoBs: calculo.subtotalExentoBs,
          baseImponible16Bs: calculo.baseImponible16Bs,
          iva16Bs: calculo.iva16Bs,
          baseImponible8Bs: calculo.baseImponible8Bs,
          iva8Bs: calculo.iva8Bs,
          baseIgtfBs: calculo.baseIgtfBs,
          igtf3Bs: calculo.igtf3Bs,
          totalAntesIgtfBs: calculo.totalAntesIgtfBs,
          totalBs: calculo.totalBs,
          totalRefUsdBcv: calculo.totalRefUsdBcv,
          observaciones,
          creadoPorId: actor.id,
          creadoPorNombre: actor.name,
          items: {
            create: calculo.items.map((item) => ({
              orden: item.orden,
              productoId: item.productoId,
              codigo: item.codigo,
              descripcion: item.descripcion,
              cantidad: item.cantidad,
              tipoImpuesto: item.tipoImpuesto,
              alicuotaIva: item.alicuotaIva,
              precioUnitarioBaseBs: item.precioUnitarioBaseBs,
              subtotalBaseBs: item.subtotalBaseBs,
            })),
          },
        },
        select: { id: true },
      });

      // Incrementar correlativo correspondiente solo si el número ingresado alcanza o avanza la secuencia
      const usedDocNum = extractControlNumericSuffix(numeroDocumento, seriePrefix);
      const nextFacturaSeq =
        tipoDocumento === "FACTURA"
          ? usedDocNum !== null && usedDocNum >= config.proximoNumeroFactura
            ? usedDocNum + 1
            : config.proximoNumeroFactura
          : config.proximoNumeroFactura;
      const nextNcSeq =
        tipoDocumento === "NOTA_CREDITO"
          ? usedDocNum !== null && usedDocNum >= config.proximoNumeroNotaCredito
            ? usedDocNum + 1
            : config.proximoNumeroNotaCredito
          : config.proximoNumeroNotaCredito;
      const nextNdSeq =
        tipoDocumento === "NOTA_DEBITO"
          ? usedDocNum !== null && usedDocNum >= config.proximoNumeroNotaDebito
            ? usedDocNum + 1
            : config.proximoNumeroNotaDebito
          : config.proximoNumeroNotaDebito;

      const usedControlNum = extractControlNumericSuffix(
        emission.numeroControlAsignado,
        config.prefijoControl
      );
      const nextControl =
        usedControlNum !== null && usedControlNum >= config.proximoNumeroControl
          ? usedControlNum + 1
          : config.proximoNumeroControl;

      await tx.configuracionFiscal.update({
        where: { id: DEFAULT_FISCAL_CONFIG.id },
        data: {
          proximoNumeroFactura: nextFacturaSeq,
          proximoNumeroNotaCredito: nextNcSeq,
          proximoNumeroNotaDebito: nextNdSeq,
          proximoNumeroControl: nextControl,
        },
      });

      // Si el cliente existe y no tenía domicilio fiscal guardado, persistirlo
      if (clienteId) {
        await tx.client.updateMany({
          where: {
            id: clienteId,
            OR: [{ domicilioFiscal: null }, { domicilioFiscal: "" }],
          },
          data: {
            domicilioFiscal: clientCheck.clienteDomicilioFiscal.slice(0, 300),
          },
        });
      }

      const auditAction =
        tipoDocumento === "NOTA_CREDITO"
          ? "NOTA_CREDITO"
          : tipoDocumento === "NOTA_DEBITO"
            ? "NOTA_DEBITO"
            : "EMISION";

      await tx.auditoriaFiscal.create({
        data: {
          facturaId: created.id,
          accion: auditAction,
          usuarioNombre: actor.name,
          detalleJson: {
            tipoDocumento,
            numeroDocumento,
            numeroControl: emission.numeroControlAsignado,
            totalBs: calculo.totalBs,
            tasaBcv: calculo.tasaBcv4,
            proveedor: emission.proveedorNombre,
            notaEntregaId,
            facturaAfectadaId,
          },
        },
      });

      return created.id;
    });

    const detail = await getFiscalDocumentDetail(createdId);
    if (!detail) {
      throw new FiscalServiceError("No se pudo leer el documento recién emitido.", 500);
    }
    return detail;
  } catch (err) {
    if (err instanceof FiscalServiceError) throw err;
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new FiscalServiceError(
        "Conflicto de unicidad en N° de Control, N° de Documento o Nota de Entrega activa.",
        409
      );
    }
    throw err;
  }
}

// Anula un documento fiscal conservando correlativo y N° de control (nunca borra)
export async function voidFiscalDocument(
  id: string,
  motivoRaw: unknown,
  actor: FiscalActor
): Promise<FacturaFiscalDetailDto> {
  const motivoCheck = validateMotivoAnulacionFiscal(motivoRaw);
  if (!motivoCheck.ok) {
    throw new FiscalServiceError(motivoCheck.error, 400, "motivoAnulacion");
  }

  await prisma.$transaction(async (tx) => {
    const existing = await tx.facturaFiscal.findUnique({
      where: { id },
      select: {
        id: true,
        estado: true,
        numeroDocumento: true,
        numeroControl: true,
        tipoDocumento: true,
      },
    });
    if (!existing) {
      throw new FiscalServiceError("Documento fiscal no encontrado.", 404);
    }
    if (existing.estado === "ANULADA") {
      throw new FiscalServiceError("Este documento fiscal ya se encuentra anulado.", 409);
    }

    // Bloquea la anulación de facturas con devoluciones activas para evitar doble descuento de IVA en el Libro de Ventas
    if (existing.tipoDocumento === "FACTURA") {
      const activeDerivedCount = await tx.facturaFiscal.count({
        where: {
          facturaAfectadaId: existing.id,
          estado: "EMITIDA",
        },
      });
      if (activeDerivedCount > 0) {
        throw new FiscalServiceError(
          "No se puede anular una factura que tiene devoluciones (Notas de Crédito) emitidas. Emite otra devolución por el saldo restante si corresponde.",
          400,
          "estado"
        );
      }
    }

    await tx.facturaFiscal.update({
      where: { id },
      data: {
        estado: "ANULADA",
        motivoAnulacion: motivoCheck.motivo,
        anuladaEn: new Date(),
        anuladaPorId: actor.id,
        anuladaPorNombre: actor.name,
      },
    });

    await tx.auditoriaFiscal.create({
      data: {
        facturaId: id,
        accion: "ANULACION",
        usuarioNombre: actor.name,
        detalleJson: {
          numeroDocumento: existing.numeroDocumento,
          numeroControl: existing.numeroControl,
          motivoAnulacion: motivoCheck.motivo,
        },
      },
    });
  });

  const detail = await getFiscalDocumentDetail(id);
  if (!detail) {
    throw new FiscalServiceError("Documento fiscal no encontrado.", 404);
  }
  return detail;
}

// Registra auditoría de cada impresión (original en Forma Libre o copia)
export async function recordFiscalPrint(
  id: string,
  mode: ModoImpresionFiscal,
  actor: FiscalActor
): Promise<void> {
  const doc = await prisma.facturaFiscal.findUnique({
    where: { id },
    select: { id: true, numeroDocumento: true, numeroControl: true },
  });
  if (!doc) {
    throw new FiscalServiceError("Documento fiscal no encontrado.", 404);
  }

  await prisma.auditoriaFiscal.create({
    data: {
      facturaId: doc.id,
      accion:
        mode === "PREIMPRESO" ? "IMPRESION_ORIGINAL" : "IMPRESION_COPIA",
      usuarioNombre: actor.name,
      detalleJson: {
        modo: mode,
        numeroDocumento: doc.numeroDocumento,
        numeroControl: doc.numeroControl,
      },
    },
  });
}

export async function getFiscalDocumentDetail(
  id: string
): Promise<FacturaFiscalDetailDto | null> {
  const row = await prisma.facturaFiscal.findUnique({
    where: { id },
    include: {
      notaEntrega: { select: { noteNumber: true } },
      facturaAfectada: {
        select: {
          numeroDocumento: true,
          numeroControl: true,
          fechaEmision: true,
          documentosDerivados: {
            orderBy: { numeroDocumento: "asc" },
            select: {
              id: true,
              tipoDocumento: true,
              numeroDocumento: true,
              numeroControl: true,
              estado: true,
              fechaEmision: true,
              totalBs: true,
              items: {
                select: {
                  productoId: true,
                  descripcion: true,
                  cantidad: true,
                },
              },
            },
          },
        },
      },
      items: { orderBy: { orden: "asc" } },
      documentosDerivados: {
        orderBy: { numeroDocumento: "asc" },
        select: {
          id: true,
          tipoDocumento: true,
          numeroDocumento: true,
          numeroControl: true,
          estado: true,
          fechaEmision: true,
          totalBs: true,
          items: {
            select: {
              productoId: true,
              descripcion: true,
              cantidad: true,
            },
          },
        },
      },
      auditorias: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!row) return null;

  return {
    id: row.id,
    tipoDocumento: row.tipoDocumento,
    numeroDocumento: row.numeroDocumento,
    numeroControl: row.numeroControl,
    estado: row.estado,
    fechaEmision: row.fechaEmision.toISOString(),
    condicionPago: row.condicionPago,
    fechaVencimiento: row.fechaVencimiento
      ? row.fechaVencimiento.toISOString()
      : null,
    tasaBcv: row.tasaBcv.toString(),
    fechaTasaBcv: row.fechaTasaBcv.toISOString(),
    modoEmision: row.modoEmision,
    clienteId: row.clienteId,
    clienteNombre: row.clienteNombre,
    clienteRif: row.clienteRif,
    clienteDomicilioFiscal: row.clienteDomicilioFiscal,
    clienteTelefono: row.clienteTelefono,
    emisorRazonSocial: row.emisorRazonSocial,
    emisorRif: row.emisorRif,
    emisorDomicilioFiscal: row.emisorDomicilioFiscal,
    emisorTelefono: row.emisorTelefono,
    notaEntregaId: row.notaEntregaId,
    notaEntregaNumero: row.notaEntrega?.noteNumber ?? null,
    facturaAfectadaId: row.facturaAfectadaId,
    facturaAfectadaNumero: row.facturaAfectada?.numeroDocumento ?? null,
    facturaAfectadaControl: row.facturaAfectada?.numeroControl ?? null,
    facturaAfectadaFecha: row.facturaAfectada
      ? row.facturaAfectada.fechaEmision.toISOString()
      : null,
    subtotalExentoBs: row.subtotalExentoBs.toString(),
    baseImponible16Bs: row.baseImponible16Bs.toString(),
    iva16Bs: row.iva16Bs.toString(),
    baseImponible8Bs: row.baseImponible8Bs.toString(),
    iva8Bs: row.iva8Bs.toString(),
    baseIgtfBs: row.baseIgtfBs.toString(),
    igtf3Bs: row.igtf3Bs.toString(),
    totalAntesIgtfBs: row.totalAntesIgtfBs.toString(),
    totalBs: row.totalBs.toString(),
    totalRefUsdBcv: row.totalRefUsdBcv.toString(),
    observaciones: row.observaciones,
    motivoAnulacion: row.motivoAnulacion,
    anuladaEn: row.anuladaEn ? row.anuladaEn.toISOString() : null,
    anuladaPorNombre: row.anuladaPorNombre,
    creadoPorNombre: row.creadoPorNombre,
    items: row.items.map((item) => ({
      id: item.id,
      orden: item.orden,
      productoId: item.productoId,
      codigo: item.codigo,
      descripcion: item.descripcion,
      cantidad: item.cantidad.toString(),
      tipoImpuesto: item.tipoImpuesto,
      alicuotaIva: item.alicuotaIva.toString(),
      precioUnitarioBaseBs: item.precioUnitarioBaseBs.toString(),
      subtotalBaseBs: item.subtotalBaseBs.toString(),
    })),
    documentosDerivados: (
      row.facturaAfectada?.documentosDerivados ?? row.documentosDerivados
    ).map((d) => ({
      id: d.id,
      tipoDocumento: d.tipoDocumento,
      numeroDocumento: d.numeroDocumento,
      numeroControl: d.numeroControl,
      estado: d.estado,
      fechaEmision: d.fechaEmision.toISOString(),
      totalBs: d.totalBs.toString(),
      items: d.items.map((it) => ({
        productoId: it.productoId,
        descripcion: it.descripcion,
        cantidad: it.cantidad.toString(),
      })),
    })),
    auditorias: row.auditorias.map((a) => ({
      id: a.id,
      accion: a.accion,
      usuarioNombre: a.usuarioNombre,
      detalleJson: a.detalleJson,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export interface ListFiscalDocumentsFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  tipoDocumento?: TipoDocumentoFiscal | "ALL";
  estado?: EstadoDocumentoFiscal | "ALL";
  from?: string;
  to?: string;
  year?: number;
  month?: number;
}

export interface FiscalPeriodMetrics {
  totalFacturadoBs: string;
  baseImponibleBs: string;
  ivaDebitoFiscalBs: string;
  igtfBs: string;
  subtotalExentoBs: string;
  emitidasCount: number;
  anuladasCount: number;
}

export interface ListFiscalDocumentsResult {
  items: FacturaFiscalSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  metrics: FiscalPeriodMetrics;
}

export async function listFiscalDocuments(
  filters: ListFiscalDocumentsFilters = {}
): Promise<ListFiscalDocumentsResult> {
  const page = Math.max(1, Math.trunc(filters.page ?? 1));
  const pageSize = Math.min(50, Math.max(1, Math.trunc(filters.pageSize ?? 20)));
  const skip = (page - 1) * pageSize;

  const where: Prisma.FacturaFiscalWhereInput = {};

  if (filters.tipoDocumento && filters.tipoDocumento !== "ALL") {
    where.tipoDocumento = filters.tipoDocumento;
  }
  if (filters.estado && filters.estado !== "ALL") {
    where.estado = filters.estado;
  }

  if (filters.from || filters.to) {
    where.fechaEmision = {};
    if (filters.from) {
      parseIsoDateString(filters.from);
      where.fechaEmision.gte = getCaracasDayStartUtc(filters.from);
    }
    if (filters.to) {
      parseIsoDateString(filters.to);
      where.fechaEmision.lte = getCaracasDayEndUtc(filters.to);
    }
  } else if (filters.year && filters.month) {
    const { start, endExclusive } = getCaracasMonthRange(
      filters.year,
      filters.month
    );
    where.fechaEmision = { gte: start, lt: endExclusive };
  }

  const search = filters.search?.trim();
  if (search) {
    where.OR = [
      { numeroDocumento: { contains: search, mode: "insensitive" } },
      { numeroControl: { contains: search, mode: "insensitive" } },
      { clienteRif: { contains: search, mode: "insensitive" } },
      { clienteNombre: { contains: search, mode: "insensitive" } },
    ];
  }

  const [total, rows, allForMetrics] = await Promise.all([
    prisma.facturaFiscal.count({ where }),
    prisma.facturaFiscal.findMany({
      where,
      orderBy: [{ fechaEmision: "desc" }, { numeroDocumento: "desc" }],
      skip,
      take: pageSize,
      include: {
        notaEntrega: { select: { noteNumber: true } },
        facturaAfectada: { select: { numeroDocumento: true } },
      },
    }),
    prisma.facturaFiscal.findMany({
      where,
      select: {
        tipoDocumento: true,
        estado: true,
        subtotalExentoBs: true,
        baseImponible16Bs: true,
        baseImponible8Bs: true,
        iva16Bs: true,
        iva8Bs: true,
        igtf3Bs: true,
        totalBs: true,
      },
    }),
  ]);

  // Métricas agregadas con BigInt exacto (NC resta, ANULADA no suma)
  let totalFacturado = 0n;
  let baseImponible = 0n;
  let ivaDebito = 0n;
  let igtf = 0n;
  let exento = 0n;
  let emitidasCount = 0;
  let anuladasCount = 0;

  for (const r of allForMetrics) {
    if (r.estado === "ANULADA") {
      anuladasCount += 1;
      continue;
    }
    emitidasCount += 1;
    const sign = r.tipoDocumento === "NOTA_CREDITO" ? -1n : 1n;
    totalFacturado += sign * parseDecimalToScaled(r.totalBs.toString(), 2);
    baseImponible +=
      sign *
      (parseDecimalToScaled(r.baseImponible16Bs.toString(), 2) +
        parseDecimalToScaled(r.baseImponible8Bs.toString(), 2));
    ivaDebito +=
      sign *
      (parseDecimalToScaled(r.iva16Bs.toString(), 2) +
        parseDecimalToScaled(r.iva8Bs.toString(), 2));
    igtf += sign * parseDecimalToScaled(r.igtf3Bs.toString(), 2);
    exento += sign * parseDecimalToScaled(r.subtotalExentoBs.toString(), 2);
  }

  const items: FacturaFiscalSummaryDto[] = rows.map((row) => ({
    id: row.id,
    tipoDocumento: row.tipoDocumento,
    numeroDocumento: row.numeroDocumento,
    numeroControl: row.numeroControl,
    estado: row.estado,
    fechaEmision: row.fechaEmision.toISOString(),
    condicionPago: row.condicionPago,
    fechaVencimiento: row.fechaVencimiento
      ? row.fechaVencimiento.toISOString()
      : null,
    tasaBcv: row.tasaBcv.toString(),
    fechaTasaBcv: row.fechaTasaBcv.toISOString(),
    clienteId: row.clienteId,
    clienteNombre: row.clienteNombre,
    clienteRif: row.clienteRif,
    notaEntregaId: row.notaEntregaId,
    notaEntregaNumero: row.notaEntrega?.noteNumber ?? null,
    facturaAfectadaId: row.facturaAfectadaId,
    facturaAfectadaNumero: row.facturaAfectada?.numeroDocumento ?? null,
    subtotalExentoBs: row.subtotalExentoBs.toString(),
    baseImponible16Bs: row.baseImponible16Bs.toString(),
    iva16Bs: row.iva16Bs.toString(),
    baseImponible8Bs: row.baseImponible8Bs.toString(),
    iva8Bs: row.iva8Bs.toString(),
    baseIgtfBs: row.baseIgtfBs.toString(),
    igtf3Bs: row.igtf3Bs.toString(),
    totalAntesIgtfBs: row.totalAntesIgtfBs.toString(),
    totalBs: row.totalBs.toString(),
    totalRefUsdBcv: row.totalRefUsdBcv.toString(),
    creadoPorNombre: row.creadoPorNombre,
  }));

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    metrics: {
      totalFacturadoBs: centsToDecimalString(totalFacturado),
      baseImponibleBs: centsToDecimalString(baseImponible),
      ivaDebitoFiscalBs: centsToDecimalString(ivaDebito),
      igtfBs: centsToDecimalString(igtf),
      subtotalExentoBs: centsToDecimalString(exento),
      emitidasCount,
      anuladasCount,
    },
  };
}

export interface PendingDeliveryNoteForFiscalDto {
  id: string;
  noteNumber: string;
  issuedAt: string;
  dueDate: string;
  status: string;
  condicionPagoSugerida: CondicionPagoFiscal;
  paymentSummaryLabel: string;
  clienteId: string | null;
  clienteNombre: string;
  clienteRif: string;
  clienteDomicilioFiscal: string;
  clienteTelefono: string;
  totalRef: string;
  items: Array<{
    productoId: string | null;
    descripcion: string;
    cantidad: number;
    precioRefUsd: string;
    tipoImpuesto: "GRAVADO_16" | "REDUCIDO_8" | "EXENTO";
    paymentMethodLabel: string;
  }>;
}

// Lista Notas de Entrega activas que aún no tienen factura fiscal EMITIDA (solo lectura)
export async function listPendingDeliveryNotesForFiscal(
  search = "",
  limit = 30,
  dateIso?: string
): Promise<PendingDeliveryNoteForFiscalDto[]> {
  const safeLimit = Math.min(50, Math.max(1, Math.trunc(limit)));
  const trimmed = search.trim();

  const where: Prisma.DeliveryNoteWhereInput = {
    status: { not: "VOIDED" },
    facturasFiscales: {
      none: {
        tipoDocumento: "FACTURA",
        estado: "EMITIDA",
      },
    },
  };

  if (dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso.trim())) {
    parseIsoDateString(dateIso.trim());
    where.issuedAt = {
      gte: getCaracasDayStartUtc(dateIso.trim()),
      lte: getCaracasDayEndUtc(dateIso.trim()),
    };
  }

  if (trimmed) {
    where.OR = [
      { noteNumber: { contains: trimmed, mode: "insensitive" } },
      { clientNameSnapshot: { contains: trimmed, mode: "insensitive" } },
      { clientRifSnapshot: { contains: trimmed, mode: "insensitive" } },
    ];
  }

  const notes = await prisma.deliveryNote.findMany({
    where,
    orderBy: [{ issuedAt: "desc" }, { sequenceNumber: "desc" }],
    take: safeLimit,
    include: {
      client: {
        select: {
          id: true,
          name: true,
          rif: true,
          address: true,
          domicilioFiscal: true,
          phone: true,
        },
      },
      items: {
        orderBy: { lineOrder: "asc" },
        include: {
          product: {
            select: {
              id: true,
              tipoImpuesto: true,
            },
          },
          paymentAllocations: {
            select: {
              cashUsdApplied: true,
              bsApplied: true,
              payment: {
                select: {
                  bcvRateSnapshot: true,
                  methods: {
                    select: { method: true },
                  },
                },
              },
            },
          },
        },
      },
      payments: {
        select: {
          methods: {
            select: { method: true },
          },
        },
      },
    },
  });

  const METHOD_LABELS: Record<string, string> = {
    CASH_USD: "Efectivo $",
    TRANSFER_BS: "Transferencia Bs.",
    MOBILE_PAYMENT_BS: "Pago Móvil",
  };

  return notes.map((note) => {
    const uniqueMethods = Array.from(
      new Set(
        note.payments.flatMap((p) =>
          p.methods.map((m) => METHOD_LABELS[m.method] ?? m.method)
        )
      )
    );
    const paymentSummaryLabel =
      uniqueMethods.length > 0
        ? uniqueMethods.join(" + ")
        : "Sin pagos (Crédito)";

    const noteSubtotalRefCents = parseDecimalToScaled(
      note.subtotalRef.toString(),
      2
    );
    const noteTotalRefCents = parseDecimalToScaled(note.totalRef.toString(), 2);
    const noteDiscountRefCents = parseDecimalToScaled(
      note.discountTotalRef.toString(),
      2
    );
    const hasGlobalDiscount =
      noteDiscountRefCents > BigInt(0) &&
      noteSubtotalRefCents > BigInt(0) &&
      noteTotalRefCents < noteSubtotalRefCents;

    let effectiveNoteTotalUsdCents = BigInt(0);

    const mappedItems = note.items.map((item) => {
      // Toma el precio real cobrado en cada línea (Div.$ si pagó en efectivo $, Bs./Ref. si pagó en Bs. o pendiente)
      const qty = Math.max(1, item.quantity);
      let sumCashUsdCents = BigInt(0);
      let sumBsCents = BigInt(0);
      let sumPaidEquivUsdCents = BigInt(0);

      const lineMethods = new Set<string>();
      for (const alloc of item.paymentAllocations) {
        const cashCents = parseDecimalToScaled(
          alloc.cashUsdApplied.toString(),
          2
        );
        const bsCents = parseDecimalToScaled(alloc.bsApplied.toString(), 2);
        sumCashUsdCents += cashCents;
        sumBsCents += bsCents;
        sumPaidEquivUsdCents += cashCents;

        if (bsCents > BigInt(0)) {
          const rateScaled = parseDecimalToScaled(
            alloc.payment.bcvRateSnapshot.toString(),
            8
          );
          if (rateScaled > BigInt(0)) {
            const bsToUsdCents =
              (bsCents * BigInt(100_000_000) + rateScaled / BigInt(2)) /
              rateScaled;
            sumPaidEquivUsdCents += bsToUsdCents;
          }
        }

        if (cashCents > BigInt(0)) {
          lineMethods.add("Efectivo $");
        }
        if (bsCents > BigInt(0)) {
          const bsMethods = alloc.payment.methods
            .filter((m) => m.method !== "CASH_USD")
            .map((m) => METHOD_LABELS[m.method] ?? "Bs.");
          if (bsMethods.length > 0) {
            bsMethods.forEach((lbl) => lineMethods.add(lbl));
          } else {
            lineMethods.add("Bs.");
          }
        }
      }

      const totalRefCents = parseDecimalToScaled(item.totalRef.toString(), 2);
      const totalDivCents = parseDecimalToScaled(
        item.totalDivisas.toString(),
        2
      );
      const pendingCents = parseDecimalToScaled(
        item.pendingRefBalance.toString(),
        2
      );

      let effectiveTotalUsdCents = totalRefCents;
      if (sumCashUsdCents > BigInt(0) && sumBsCents === BigInt(0)) {
        effectiveTotalUsdCents =
          pendingCents === BigInt(0) ? sumCashUsdCents : totalDivCents;
      } else if (sumPaidEquivUsdCents > BigInt(0) && pendingCents === BigInt(0)) {
        effectiveTotalUsdCents = sumPaidEquivUsdCents;
      } else if (hasGlobalDiscount && sumPaidEquivUsdCents === BigInt(0)) {
        // Prorratea descuento global cuando la nota aún está pendiente de pago
        effectiveTotalUsdCents =
          (totalRefCents * noteTotalRefCents + noteSubtotalRefCents / BigInt(2)) /
          noteSubtotalRefCents;
      }

      const effectiveUnitUsdCents =
        (effectiveTotalUsdCents + BigInt(Math.floor(qty / 2))) / BigInt(qty);
      effectiveNoteTotalUsdCents += effectiveUnitUsdCents * BigInt(qty);

      const paymentMethodLabel =
        lineMethods.size > 0
          ? Array.from(lineMethods).join(" + ")
          : "Pendiente";

      return {
        productoId: item.productId,
        descripcion: item.descriptionSnapshot,
        cantidad: item.quantity,
        precioRefUsd: centsToDecimalString(effectiveUnitUsdCents),
        tipoImpuesto: item.product?.tipoImpuesto ?? "GRAVADO_16",
        paymentMethodLabel,
      };
    });

    return {
      id: note.id,
      noteNumber: note.noteNumber,
      issuedAt: note.issuedAt.toISOString(),
      dueDate: note.dueDate,
      status: note.status,
      condicionPagoSugerida: note.status === "PAID" ? "CONTADO" : "CREDITO",
      paymentSummaryLabel,
      clienteId: note.clientId,
      clienteNombre: note.client?.name ?? note.clientNameSnapshot,
      clienteRif: note.client?.rif ?? note.clientRifSnapshot ?? "",
      clienteDomicilioFiscal:
        note.client?.domicilioFiscal ??
        note.client?.address ??
        note.clientAddressSnapshot ??
        "",
      clienteTelefono: note.client?.phone ?? note.clientPhoneSnapshot ?? "",
      totalRef: centsToDecimalString(effectiveNoteTotalUsdCents),
      items: mappedItems,
    };
  });
}

// Permite guardar el domicilio fiscal faltante del cliente inline desde Facturación Fiscal
export async function saveClientDomicilioFiscal(
  clientId: string,
  domicilioFiscalRaw: unknown
): Promise<{ id: string; domicilioFiscal: string }> {
  const domicilioFiscal =
    typeof domicilioFiscalRaw === "string" ? domicilioFiscalRaw.trim() : "";
  if (domicilioFiscal.length < 5 || domicilioFiscal.length > 300) {
    throw new FiscalServiceError(
      "El domicilio fiscal debe tener entre 5 y 300 caracteres.",
      400,
      "domicilioFiscal"
    );
  }

  const updated = await prisma.client.update({
    where: { id: clientId },
    data: { domicilioFiscal },
    select: { id: true, domicilioFiscal: true },
  });

  return {
    id: updated.id,
    domicilioFiscal: updated.domicilioFiscal ?? domicilioFiscal,
  };
}
