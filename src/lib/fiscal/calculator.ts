// Motor de cálculo fiscal SENIAT con aritmética exacta BigInt (cero errores IEEE 754)

import {
  centsToDecimalString,
  parseDecimalToScaled,
  roundHalfUp,
  type Cents,
} from "../money.ts";
import type {
  ModoPrecioCatalogoFiscal,
  TipoContribuyenteFiscal,
  TipoImpuestoFiscal,
} from "./types.ts";

const RATE_SCALE = 8;
const RATE_FACTOR = 100_000_000n;
const QTY_SCALE = 3;
const QTY_FACTOR = 1_000n;

export interface FiscalItemInput {
  productoId?: string | null;
  codigo?: string | null;
  descripcion: string;
  cantidad: string | number;
  tipoImpuesto: TipoImpuestoFiscal;
  // Permite suministrar precio en Bs. o precio referencial USD (nunca Div.$ efectivo)
  precioBs?: string | number | null;
  precioRefUsd?: string | number | null;
}

export interface FiscalCalculationInput {
  items: FiscalItemInput[];
  tasaBcv: string | number;
  modoPrecioCatalogo: ModoPrecioCatalogoFiscal;
  tipoContribuyente: TipoContribuyenteFiscal;
  montoDivisasBs?: string | number | null;
}

export interface CalculatedFiscalItem {
  orden: number;
  productoId: string | null;
  codigo: string | null;
  descripcion: string;
  cantidadScaled: bigint;
  cantidad: string;
  tipoImpuesto: TipoImpuestoFiscal;
  alicuotaIva: string;
  alicuotaPct: number;
  precioListaBsCents: Cents;
  precioUnitarioBaseBsCents: Cents;
  precioUnitarioBaseBs: string;
  subtotalBaseBsCents: Cents;
  subtotalBaseBs: string;
}

export interface FiscalCalculationResult {
  items: CalculatedFiscalItem[];
  tasaBcvScaled: bigint;
  tasaBcv4: string;
  subtotalExentoBsCents: Cents;
  baseImponible16BsCents: Cents;
  iva16BsCents: Cents;
  baseImponible8BsCents: Cents;
  iva8BsCents: Cents;
  totalAntesIgtfBsCents: Cents;
  baseIgtfBsCents: Cents;
  igtf3BsCents: Cents;
  totalBsCents: Cents;
  totalRefUsdBcvCents: Cents;
  subtotalExentoBs: string;
  baseImponible16Bs: string;
  iva16Bs: string;
  baseImponible8Bs: string;
  iva8Bs: string;
  totalAntesIgtfBs: string;
  baseIgtfBs: string;
  igtf3Bs: string;
  totalBs: string;
  totalRefUsdBcv: string;
}

export function getAlicuotaPct(tipoImpuesto: TipoImpuestoFiscal): number {
  switch (tipoImpuesto) {
    case "GRAVADO_16":
      return 16;
    case "REDUCIDO_8":
      return 8;
    case "EXENTO":
      return 0;
  }
}

export function formatQuantityScaled(qtyScaled: bigint): string {
  const isNeg = qtyScaled < 0n;
  const abs = isNeg ? -qtyScaled : qtyScaled;
  const intPart = abs / QTY_FACTOR;
  const fracPart = (abs % QTY_FACTOR).toString().padStart(QTY_SCALE, "0");
  return `${isNeg ? "-" : ""}${intPart}.${fracPart}`;
}

export function formatTasa4(rateScaled: bigint): string {
  const scaled4 = roundHalfUp(rateScaled, 10_000n, 0);
  const intPart = scaled4 / 10_000n;
  const fracPart = (scaled4 % 10_000n).toString().padStart(4, "0");
  return `${intPart}.${fracPart}`;
}

// Convierte precio USD referencial a Bs. redondeado a 2 decimales (HALF_UP)
export function convertRefUsdToBsCents(
  precioRefUsd: string | number,
  tasaBcvScaled: bigint
): Cents {
  if (tasaBcvScaled <= 0n) {
    throw new RangeError("La tasa BCV debe ser mayor que cero.");
  }
  const usdCents = parseDecimalToScaled(precioRefUsd, 2);
  if (usdCents <= 0n) {
    throw new RangeError("El precio referencial USD debe ser mayor que cero.");
  }
  return roundHalfUp(usdCents * tasaBcvScaled, RATE_FACTOR, 0);
}

// Anexa marca legal (E) al final de la descripción de ítems exentos si no la tiene
export function formatFiscalItemDescription(
  descripcion: string,
  tipoImpuesto: TipoImpuestoFiscal
): string {
  const trimmed = descripcion.trim();
  if (tipoImpuesto !== "EXENTO") return trimmed;
  if (/\(E\)$/i.test(trimmed)) return trimmed;
  return `${trimmed} (E)`;
}

// Ejecuta el cálculo fiscal íntegro a nivel de ítems y documento (SENIAT)
export function calculateFiscalDocument(
  input: FiscalCalculationInput
): FiscalCalculationResult {
  const tasaBcvScaled = parseDecimalToScaled(input.tasaBcv, RATE_SCALE);
  if (tasaBcvScaled <= 0n) {
    throw new RangeError("La tasa BCV debe ser mayor que cero.");
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new RangeError("Debe incluir al menos un ítem en el documento fiscal.");
  }

  const calculatedItems: CalculatedFiscalItem[] = [];
  let subtotalExentoBsCents = 0n;
  let baseImponible16BsCents = 0n;
  let baseImponible8BsCents = 0n;

  for (let idx = 0; idx < input.items.length; idx++) {
    const item = input.items[idx];
    const descripcion = item.descripcion?.trim() ?? "";
    if (!descripcion) {
      throw new RangeError(`El ítem #${idx + 1} requiere una descripción.`);
    }

    const cantidadScaled = parseDecimalToScaled(item.cantidad, QTY_SCALE);
    if (cantidadScaled <= 0n) {
      throw new RangeError(`La cantidad del ítem #${idx + 1} debe ser mayor que cero.`);
    }

    let precioListaBsCents: Cents;
    if (
      item.precioBs !== undefined &&
      item.precioBs !== null &&
      String(item.precioBs).trim() !== ""
    ) {
      precioListaBsCents = parseDecimalToScaled(item.precioBs, 2);
    } else if (
      item.precioRefUsd !== undefined &&
      item.precioRefUsd !== null &&
      String(item.precioRefUsd).trim() !== ""
    ) {
      precioListaBsCents = convertRefUsdToBsCents(item.precioRefUsd, tasaBcvScaled);
    } else {
      throw new RangeError(`El ítem #${idx + 1} debe indicar precio en Bs. o USD referencial.`);
    }

    if (precioListaBsCents <= 0n) {
      throw new RangeError(`El precio del ítem #${idx + 1} debe ser mayor que cero.`);
    }

    const alicuotaPct = getAlicuotaPct(item.tipoImpuesto);
    let precioUnitarioBaseBsCents: Cents;

    if (item.tipoImpuesto === "EXENTO") {
      precioUnitarioBaseBsCents = precioListaBsCents;
    } else if (input.modoPrecioCatalogo === "IVA_INCLUIDO") {
      // Base unitaria = round2(precioListaBs / (1 + alicuota / 100))
      precioUnitarioBaseBsCents = roundHalfUp(
        precioListaBsCents * 100n,
        BigInt(100 + alicuotaPct),
        0
      );
    } else {
      precioUnitarioBaseBsCents = precioListaBsCents;
    }

    // subtotalBaseBs = round2(cantidad * precioUnitarioBaseBs)
    const subtotalBaseBsCents = roundHalfUp(
      cantidadScaled * precioUnitarioBaseBsCents,
      QTY_FACTOR,
      0
    );

    if (item.tipoImpuesto === "EXENTO") {
      subtotalExentoBsCents += subtotalBaseBsCents;
    } else if (item.tipoImpuesto === "GRAVADO_16") {
      baseImponible16BsCents += subtotalBaseBsCents;
    } else if (item.tipoImpuesto === "REDUCIDO_8") {
      baseImponible8BsCents += subtotalBaseBsCents;
    }

    calculatedItems.push({
      orden: idx + 1,
      productoId: item.productoId ?? null,
      codigo: item.codigo?.trim() || null,
      descripcion,
      cantidadScaled,
      cantidad: formatQuantityScaled(cantidadScaled),
      tipoImpuesto: item.tipoImpuesto,
      alicuotaIva: `${alicuotaPct.toFixed(2)}`,
      alicuotaPct,
      precioListaBsCents,
      precioUnitarioBaseBsCents,
      precioUnitarioBaseBs: centsToDecimalString(precioUnitarioBaseBsCents),
      subtotalBaseBsCents,
      subtotalBaseBs: centsToDecimalString(subtotalBaseBsCents),
    });
  }

  // Impuestos calculados a nivel de documento (estándar SENIAT)
  const iva16BsCents = roundHalfUp(baseImponible16BsCents * 16n, 100n, 0);
  const iva8BsCents = roundHalfUp(baseImponible8BsCents * 8n, 100n, 0);
  const totalAntesIgtfBsCents =
    subtotalExentoBsCents +
    baseImponible16BsCents +
    iva16BsCents +
    baseImponible8BsCents +
    iva8BsCents;

  // IGTF 3% condicional: solo Contribuyente Especial y monto pagado en divisas > 0
  let baseIgtfBsCents = 0n;
  let igtf3BsCents = 0n;

  if (
    input.tipoContribuyente === "ESPECIAL" &&
    input.montoDivisasBs !== undefined &&
    input.montoDivisasBs !== null &&
    String(input.montoDivisasBs).trim() !== ""
  ) {
    const rawDivisasCents = parseDecimalToScaled(input.montoDivisasBs, 2);
    if (rawDivisasCents < 0n) {
      throw new RangeError("El monto cobrado en divisas no puede ser negativo.");
    }
    if (rawDivisasCents > 0n) {
      baseIgtfBsCents =
        rawDivisasCents > totalAntesIgtfBsCents
          ? totalAntesIgtfBsCents
          : rawDivisasCents;
      igtf3BsCents = roundHalfUp(baseIgtfBsCents * 3n, 100n, 0);
    }
  }

  const totalBsCents = totalAntesIgtfBsCents + igtf3BsCents;

  // Equivalente USD calculado estrictamente a la tasa oficial BCV
  const totalRefUsdBcvCents = roundHalfUp(
    totalBsCents * RATE_FACTOR,
    tasaBcvScaled,
    0
  );

  const result: FiscalCalculationResult = {
    items: calculatedItems,
    tasaBcvScaled,
    tasaBcv4: formatTasa4(tasaBcvScaled),
    subtotalExentoBsCents,
    baseImponible16BsCents,
    iva16BsCents,
    baseImponible8BsCents,
    iva8BsCents,
    totalAntesIgtfBsCents,
    baseIgtfBsCents,
    igtf3BsCents,
    totalBsCents,
    totalRefUsdBcvCents,
    subtotalExentoBs: centsToDecimalString(subtotalExentoBsCents),
    baseImponible16Bs: centsToDecimalString(baseImponible16BsCents),
    iva16Bs: centsToDecimalString(iva16BsCents),
    baseImponible8Bs: centsToDecimalString(baseImponible8BsCents),
    iva8Bs: centsToDecimalString(iva8BsCents),
    totalAntesIgtfBs: centsToDecimalString(totalAntesIgtfBsCents),
    baseIgtfBs: centsToDecimalString(baseIgtfBsCents),
    igtf3Bs: centsToDecimalString(igtf3BsCents),
    totalBs: centsToDecimalString(totalBsCents),
    totalRefUsdBcv: centsToDecimalString(totalRefUsdBcvCents),
  };

  assertFiscalCalculationIntegrity(result);
  return result;
}

// Aserción de integridad matemática obligatoria antes de persistir
export function assertFiscalCalculationIntegrity(
  calc: FiscalCalculationResult
): void {
  if (calc.tasaBcvScaled <= 0n) {
    throw new Error("Integridad fiscal fallida: la tasa BCV debe ser positiva.");
  }
  if (calc.items.length === 0) {
    throw new Error("Integridad fiscal fallida: el documento no contiene ítems.");
  }
  if (calc.totalBsCents <= 0n) {
    throw new Error("Integridad fiscal fallida: el total en Bs. debe ser mayor que cero.");
  }

  const sumBeforeIgtf =
    calc.subtotalExentoBsCents +
    calc.baseImponible16BsCents +
    calc.iva16BsCents +
    calc.baseImponible8BsCents +
    calc.iva8BsCents;

  if (sumBeforeIgtf !== calc.totalAntesIgtfBsCents) {
    throw new Error("Integridad fiscal fallida: descuadre en total antes de IGTF.");
  }

  if (calc.totalAntesIgtfBsCents + calc.igtf3BsCents !== calc.totalBsCents) {
    throw new Error("Integridad fiscal fallida: descuadre en total general Bs.");
  }
}
