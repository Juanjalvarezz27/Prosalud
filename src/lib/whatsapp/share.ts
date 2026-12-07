import { normalizeWhatsappPhone } from "../clients/normalize.ts";
import {
  addCaracasDays,
  formatCaracasIsoDate,
  formatDateVe,
  getCaracasDayStartUtc,
  QUOTE_VALIDITY_DAYS,
} from "../dates.ts";
import { formatNumberVe } from "../format.ts";
import {
  centsToNumber,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "../money.ts";
import {
  fetchPdfBlobCached,
  triggerPdfBlobDownload,
} from "../pdf/client-download.ts";
import { notify } from "../notify.ts";

export const WHATSAPP_MESSAGE_VARIANT_COUNT = 10;

export interface QuoteWhatsAppMessageInput {
  quoteNumber: string;
  clientName: string;
  totalDivisas: number;
  totalBs: number;
  bcvRate: number;
  createdAt?: string | null;
  isConverted?: boolean;
  validUntilDate?: string | null;
  publicUrl?: string | null;
  variantIndex?: number;
}

export interface DeliveryNoteWhatsAppMessageInput {
  noteNumber: string;
  clientName: string;
  totalDivisas: number;
  totalBs: number;
  bcvRate: number;
  pendingRefBalance: number;
  pendingDivisas: number;
  dueDate: string;
  isVoided?: boolean;
  publicUrl?: string | null;
  variantIndex?: number;
}

export interface CollectionReminderNoteInput {
  noteNumber: string;
  pendingRefBalance: number;
  pendingDivisas: number;
  dueDate: string;
  isOverdue?: boolean;
}

export interface CollectionReminderMessageInput {
  clientName: string;
  totalPendingRef: number;
  totalPendingDivisas: number;
  bcvRate?: number | string | null;
  openNotes: CollectionReminderNoteInput[];
  variantIndex?: number;
}

export interface WhatsAppDocumentShareConfig {
  clientName: string;
  clientPhone?: string | null;
  message: string | (() => string);
  shareTitle?: string;
  publicSharePath?: string | null;
}

export type SharePdfResult =
  | { status: "shared_native"; phone: string }
  | { status: "opened_link"; phone: string }
  | { status: "opened_fallback"; phone: string }
  | { status: "cancelled" }
  | { status: "needs_phone" }
  | { status: "error"; message: string };

function pickVariantIndex(explicitIndex?: number): number {
  if (
    typeof explicitIndex === "number" &&
    Number.isInteger(explicitIndex) &&
    explicitIndex >= 0
  ) {
    return explicitIndex % WHATSAPP_MESSAGE_VARIANT_COUNT;
  }
  return Math.floor(Math.random() * WHATSAPP_MESSAGE_VARIANT_COUNT);
}

// Normaliza un teléfono venezolano y retorna null si falta o es inválido (8.5 / 8.6)
export function resolveWhatsAppPhone(raw: string | null | undefined): string | null {
  const result = normalizeWhatsappPhone(raw);
  if (!result.valid || !result.phone) {
    return null;
  }
  return result.phone;
}

// Construye enlace wa.me con teléfono normalizado y mensaje prellenado (sin WhatsApp Business API)
export function buildWhatsAppUrl(phone: string, message?: string): string {
  const normalized = resolveWhatsAppPhone(phone);
  if (!normalized) {
    throw new Error("El teléfono WhatsApp no es válido.");
  }
  const base = `https://wa.me/${normalized}`;
  if (!message || !message.trim()) {
    return base;
  }
  return `${base}?text=${encodeURIComponent(message)}`;
}

// Formatea fecha YYYY-MM-DD o ISO completo en hora de Caracas sin desfase de día
function formatVeDateSafe(value: string): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return formatDateVe(getCaracasDayStartUtc(trimmed));
  }
  return formatDateVe(trimmed);
}

// 10 variaciones naturales para cotizaciones evitando mensajes idénticos repetitivos en WhatsApp
export function buildQuoteWhatsAppMessage({
  quoteNumber,
  clientName,
  totalDivisas,
  totalBs,
  bcvRate,
  createdAt,
  isConverted = false,
  validUntilDate,
  publicUrl,
  variantIndex,
}: QuoteWhatsAppMessageInput): string {
  const usdStr = `$${formatNumberVe(totalDivisas)}`;
  const bsStr = `${formatNumberVe(totalBs)} Bs.`;
  const rateStr = `${formatNumberVe(bcvRate, 2)} Bs/$`;

  let resolvedValidUntil = validUntilDate ?? null;
  if (!resolvedValidUntil && !isConverted && createdAt) {
    const createdIso = formatCaracasIsoDate(createdAt);
    const validCal = addCaracasDays(createdIso, QUOTE_VALIDITY_DAYS);
    resolvedValidUntil = `${validCal.year}-${String(validCal.month).padStart(2, "0")}-${String(validCal.day).padStart(2, "0")}`;
  }
  const validLabel = resolvedValidUntil ? formatVeDateSafe(resolvedValidUntil) : null;

  const variants: Array<() => string[]> = [
    () => [
      `Hola ${clientName}, le enviamos la cotización ${quoteNumber} de ProSalud Servicios Integrales.`,
      `Total en efectivo $: ${usdStr}`,
      `Total en Bs.: ${bsStr} (Tasa BCV ${rateStr})`,
      ...(validLabel ? [`Válida hasta el ${validLabel}.`] : []),
      ...(publicUrl ? [`Ver y descargar PDF: ${publicUrl}`] : []),
    ],
    () => [
      `Buen día ${clientName}. Por aquí le compartimos su presupuesto ${quoteNumber} de ProSalud Servicios Integrales.`,
      ...(validLabel ? [`Vigencia del presupuesto: hasta el ${validLabel}.`] : []),
      `Monto en Bs.: ${bsStr} (BCV ${rateStr}) | En efectivo $: ${usdStr}`,
      ...(publicUrl ? [`Puede consultar el PDF aquí: ${publicUrl}`] : []),
    ],
    () => [
      `Saludos ${clientName}, adjunto el enlace con la cotización ${quoteNumber} solicitada a ProSalud.`,
      ...(publicUrl ? [`Enlace del documento: ${publicUrl}`] : []),
      `• Pago en efectivo $: ${usdStr}`,
      `• Pago en Bs.: ${bsStr} (Tasa BCV ${rateStr})`,
      ...(validLabel ? [`• Válida hasta: ${validLabel}`] : []),
    ],
    () => [
      `Estimado(a) ${clientName}, ya se encuentra lista su cotización ${quoteNumber} (ProSalud Servicios Integrales).`,
      `El total es de ${usdStr} en efectivo $ o ${bsStr} a tasa BCV (${rateStr}).`,
      ...(validLabel ? [`Esta cotización se mantiene vigente hasta el ${validLabel}.`] : []),
      ...(publicUrl ? [`Descargue su PDF en: ${publicUrl}`] : []),
    ],
    () => [
      `Hola ${clientName}, gracias por cotizar con ProSalud Servicios Integrales. Le dejamos los detalles de la cotización ${quoteNumber}:`,
      `Total divisas ($): ${usdStr}`,
      `Total bolívares (Bs.): ${bsStr} · Tasa BCV ${rateStr}`,
      ...(validLabel ? [`Fecha límite de vigencia: ${validLabel}.`] : []),
      ...(publicUrl ? [`Abrir PDF: ${publicUrl}`] : []),
    ],
    () => [
      `Qué tal ${clientName}, le hacemos llegar la cotización ${quoteNumber} de parte de ProSalud.`,
      `Total a pagar: ${bsStr} (calculado a ${rateStr}) o ${usdStr} si cancela en efectivo $.`,
      ...(validLabel ? [`Presupuesto válido hasta el ${validLabel}.`] : []),
      ...(publicUrl ? [`Aquí tiene el PDF: ${publicUrl}`] : []),
    ],
    () => [
      `Hola ${clientName}, de ProSalud Servicios Integrales le enviamos el resumen de su cotización ${quoteNumber}.`,
      ...(validLabel ? [`Válida hasta el ${validLabel}.`] : []),
      `Efectivo $: ${usdStr} | Bolívares: ${bsStr} (Tasa BCV ${rateStr}).`,
      ...(publicUrl ? [`Ver documento completo: ${publicUrl}`] : []),
      `Quedamos a su orden para confirmar.`,
    ],
    () => [
      `Cordial saludo ${clientName}. Compartimos con usted la cotización ${quoteNumber} de ProSalud.`,
      ...(publicUrl ? [`PDF disponible en: ${publicUrl}`] : []),
      `Importe en efectivo $: ${usdStr}`,
      `Importe en Bs.: ${bsStr} (tasa BCV ${rateStr})`,
      ...(validLabel ? [`Vigente hasta el ${validLabel}.`] : []),
    ],
    () => [
      `Hola ${clientName}, por acá le remitimos su presupuesto ${quoteNumber} emitido en ProSalud Servicios Integrales.`,
      `Si paga en Bs.: ${bsStr} (Tasa BCV ${rateStr}).`,
      `Si paga en efectivo $: ${usdStr}.`,
      ...(validLabel ? [`Vigencia: hasta el ${validLabel}.`] : []),
      ...(publicUrl ? [`Ver o descargar PDF: ${publicUrl}`] : []),
    ],
    () => [
      `Estimado(a) ${clientName}, le enviamos los datos de la cotización ${quoteNumber} de ProSalud:`,
      `• En efectivo $: ${usdStr}`,
      `• En Bs.: ${bsStr} (BCV ${rateStr})`,
      ...(validLabel ? [`• Vence el ${validLabel}`] : []),
      ...(publicUrl ? [`• PDF: ${publicUrl}`] : []),
    ],
  ];

  const idx = pickVariantIndex(variantIndex);
  return variants[idx]().join("\n");
}

// 10 variaciones naturales para notas de entrega (pagadas, crédito y anuladas)
export function buildDeliveryNoteWhatsAppMessage({
  noteNumber,
  clientName,
  totalDivisas,
  totalBs,
  bcvRate,
  pendingRefBalance,
  pendingDivisas,
  dueDate,
  isVoided = false,
  publicUrl,
  variantIndex,
}: DeliveryNoteWhatsAppMessageInput): string {
  const idx = pickVariantIndex(variantIndex);

  if (isVoided) {
    const voidedVariants: Array<() => string[]> = [
      () => [
        `Hola ${clientName}, le compartimos el comprobante de la Nota de Entrega N° ${noteNumber} (ANULADA) de ProSalud Servicios Integrales.`,
        ...(publicUrl ? [`Ver y descargar PDF: ${publicUrl}`] : []),
      ],
      () => [
        `Buen día ${clientName}, le enviamos copia de la Nota de Entrega N° ${noteNumber}, la cual figura como ANULADA en ProSalud.`,
        ...(publicUrl ? [`Consultar PDF: ${publicUrl}`] : []),
      ],
      () => [
        `Saludos ${clientName}, aquí tiene el respaldo de la Nota de Entrega N° ${noteNumber} (estado: ANULADA) de ProSalud Servicios Integrales.`,
        ...(publicUrl ? [`Enlace al comprobante: ${publicUrl}`] : []),
      ],
      () => [
        `Estimado(a) ${clientName}, remitimos el documento correspondiente a la Nota de Entrega N° ${noteNumber} (ANULADA).`,
        ...(publicUrl ? [`PDF disponible en: ${publicUrl}`] : []),
      ],
      () => [
        `Hola ${clientName}, adjuntamos el enlace de la Nota de Entrega N° ${noteNumber} (ANULADA) emitida en ProSalud.`,
        ...(publicUrl ? [`Abrir PDF: ${publicUrl}`] : []),
      ],
      () => [
        `Cordial saludo ${clientName}. Le compartimos la Nota de Entrega N° ${noteNumber} con marca ANULADA para su control.`,
        ...(publicUrl ? [`Descargar PDF: ${publicUrl}`] : []),
      ],
      () => [
        `Hola ${clientName}, de ProSalud Servicios Integrales le hacemos llegar el comprobante de anulación de la Nota N° ${noteNumber} (ANULADA).`,
        ...(publicUrl ? [`Ver documento: ${publicUrl}`] : []),
      ],
      () => [
        `Qué tal ${clientName}, aquí puede revisar la Nota de Entrega N° ${noteNumber} (ANULADA) de ProSalud.`,
        ...(publicUrl ? [`Enlace PDF: ${publicUrl}`] : []),
      ],
      () => [
        `Estimado(a) ${clientName}, para su archivo le enviamos la Nota de Entrega N° ${noteNumber} (ANULADA).`,
        ...(publicUrl ? [`Ver o descargar PDF: ${publicUrl}`] : []),
      ],
      () => [
        `Hola ${clientName}, le dejamos el respaldo de la Nota N° ${noteNumber} (ANULADA) de ProSalud Servicios Integrales.`,
        ...(publicUrl ? [`PDF: ${publicUrl}`] : []),
      ],
    ];
    return voidedVariants[idx]().join("\n");
  }

  const usdStr = `$${formatNumberVe(totalDivisas)}`;
  const bsStr = `${formatNumberVe(totalBs)} Bs.`;
  const rateStr = `${formatNumberVe(bcvRate, 2)} Bs/$`;
  const hasBalance = pendingRefBalance > 0;
  const dueLabel = hasBalance ? formatVeDateSafe(dueDate) : "";
  const pendingUsdStr = `$${formatNumberVe(pendingDivisas)}`;
  const pendingRefStr = `$${formatNumberVe(pendingRefBalance)}`;

  const statusLineA = hasBalance
    ? `Saldo pendiente: ${pendingUsdStr} efec. $ o ${pendingRefStr} ref. (vence el ${dueLabel}).`
    : "Estado: Pagada.";
  const statusLineB = hasBalance
    ? `Por pagar: ${pendingUsdStr} efec. $ / ${pendingRefStr} ref. · Vencimiento: ${dueLabel}.`
    : "Nota cancelada en su totalidad (Pagada).";
  const statusLineC = hasBalance
    ? `Crédito con vencimiento el ${dueLabel} · Saldo: ${pendingUsdStr} efec. $ o ${pendingRefStr} ref.`
    : "Estado actual: Pagada.";

  const variants: Array<() => string[]> = [
    () => [
      `Hola ${clientName}, le enviamos la Nota de Entrega N° ${noteNumber} de ProSalud Servicios Integrales.`,
      `Total: ${usdStr} efec. $ | ${bsStr} (Tasa BCV ${rateStr})`,
      statusLineA,
      ...(publicUrl ? [`Ver y descargar PDF: ${publicUrl}`] : []),
    ],
    () => [
      `Buen día ${clientName}. Compartimos su Nota de Entrega N° ${noteNumber} emitida por ProSalud Servicios Integrales.`,
      statusLineB,
      `Monto de la nota: ${bsStr} (BCV ${rateStr}) o ${usdStr} efec. $.`,
      ...(publicUrl ? [`Consultar PDF aquí: ${publicUrl}`] : []),
    ],
    () => [
      `Saludos ${clientName}, por aquí le enviamos la Nota de Entrega N° ${noteNumber} de ProSalud.`,
      ...(publicUrl ? [`Enlace del PDF: ${publicUrl}`] : []),
      `• Total efectivo $: ${usdStr}`,
      `• Total Bs.: ${bsStr} (Tasa BCV ${rateStr})`,
      `• ${statusLineC}`,
    ],
    () => [
      `Estimado(a) ${clientName}, ya tiene disponible su Nota de Entrega N° ${noteNumber} de ProSalud Servicios Integrales.`,
      `Importe: ${usdStr} efec. $ | ${bsStr} (tasa BCV ${rateStr}).`,
      statusLineA,
      ...(publicUrl ? [`Descargue el PDF en: ${publicUrl}`] : []),
    ],
    () => [
      `Hola ${clientName}, gracias por su compra en ProSalud Servicios Integrales. Detalles de la Nota N° ${noteNumber}:`,
      `Total divisas ($): ${usdStr}`,
      `Total bolívares (Bs.): ${bsStr} · BCV ${rateStr}`,
      statusLineB,
      ...(publicUrl ? [`Abrir PDF: ${publicUrl}`] : []),
    ],
    () => [
      `Qué tal ${clientName}, le hacemos llegar su Nota de Entrega N° ${noteNumber} de ProSalud.`,
      `Total: ${bsStr} (Tasa BCV ${rateStr}) / ${usdStr} efec. $.`,
      statusLineC,
      ...(publicUrl ? [`Ver documento completo: ${publicUrl}`] : []),
    ],
    () => [
      `Cordial saludo ${clientName}. Le compartimos la Nota de Entrega N° ${noteNumber} de ProSalud Servicios Integrales.`,
      ...(publicUrl ? [`PDF disponible en: ${publicUrl}`] : []),
      `Total en efectivo $: ${usdStr} | En Bs.: ${bsStr} (BCV ${rateStr}).`,
      statusLineA,
    ],
    () => [
      `Hola ${clientName}, de ProSalud le remitimos el comprobante de la Nota N° ${noteNumber}.`,
      statusLineC,
      `Valor total: ${usdStr} efec. $ o ${bsStr} (Tasa BCV ${rateStr}).`,
      ...(publicUrl ? [`Ver y descargar PDF: ${publicUrl}`] : []),
    ],
    () => [
      `Estimado(a) ${clientName}, le enviamos los datos de su Nota de Entrega N° ${noteNumber} (ProSalud):`,
      `• Efectivo $: ${usdStr}`,
      `• Bolívares: ${bsStr} (Tasa BCV ${rateStr})`,
      `• ${statusLineB}`,
      ...(publicUrl ? [`• PDF: ${publicUrl}`] : []),
    ],
    () => [
      `Hola ${clientName}, aquí tiene el resumen y el PDF de la Nota de Entrega N° ${noteNumber} de ProSalud Servicios Integrales:`,
      `Total: ${usdStr} efec. $ | ${bsStr} (BCV ${rateStr}).`,
      statusLineA,
      ...(publicUrl ? [`Enlace directo al PDF: ${publicUrl}`] : []),
    ],
  ];

  return variants[idx]().join("\n");
}

// 10 variaciones naturales para recordatorios de cobro con saldo y vencimiento exactos (8.7)
export function buildCollectionReminderWhatsAppMessage({
  clientName,
  totalPendingRef,
  totalPendingDivisas,
  bcvRate,
  openNotes,
  variantIndex,
}: CollectionReminderMessageInput): string {
  const numericRate =
    bcvRate !== null && bcvRate !== undefined && bcvRate !== ""
      ? Number(bcvRate)
      : NaN;
  const hasValidRate = Number.isFinite(numericRate) && numericRate > 0;

  const pendingUsdStr = `$${formatNumberVe(totalPendingDivisas)}`;
  const pendingRefStr = `$${formatNumberVe(totalPendingRef)}`;
  const equivBsLine = hasValidRate
    ? `Equivalente en Bs.: ${formatNumberVe(
        centsToNumber(
          convertRefCentsToBsCents(parseCents(totalPendingRef), parseRate(numericRate))
        )
      )} Bs. (Tasa BCV ${formatNumberVe(numericRate, 2)} Bs/$)`
    : null;

  const sorted = [...openNotes].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const maxListed = 5;
  const noteLines = sorted.slice(0, maxListed).map((note) => {
    const dueLabel = formatVeDateSafe(note.dueDate);
    const statusSuffix = note.isOverdue ? " - VENCIDA" : "";
    return `- Nota N° ${note.noteNumber}: $${formatNumberVe(note.pendingDivisas)} efec. $ o $${formatNumberVe(note.pendingRefBalance)} ref. (vence el ${dueLabel}${statusSuffix})`;
  });
  if (sorted.length > maxListed) {
    noteLines.push(`...y ${sorted.length - maxListed} nota(s) adicional(es).`);
  }

  const totalLine = `Saldo total pendiente: ${pendingUsdStr} efec. $ o ${pendingRefStr} ref.`;

  const variants: Array<() => string[]> = [
    () => [
      `Hola ${clientName}, le recordamos su estado de cuenta pendiente con ProSalud Servicios Integrales:`,
      totalLine,
      ...(equivBsLine ? [equivBsLine] : []),
      ...noteLines,
      "Quedamos atentos para coordinar su pago. ¡Gracias!",
    ],
    () => [
      `Buen día ${clientName}, de ProSalud Servicios Integrales le compartimos un recordatorio amable sobre su saldo pendiente:`,
      ...noteLines,
      totalLine,
      ...(equivBsLine ? [equivBsLine] : []),
      "Por favor confírmenos cuando realice el abono o pago. ¡Muchas gracias!",
    ],
    () => [
      `Estimado(a) ${clientName}, esperamos se encuentre bien. Le enviamos el detalle de su cuenta por pagar en ProSalud:`,
      totalLine,
      ...(equivBsLine ? [equivBsLine] : []),
      ...noteLines,
      "Agradecemos su pronta gestión. Cualquier duda estamos a la orden.",
    ],
    () => [
      `Saludos ${clientName}, le hacemos llegar el resumen actualizado de sus notas pendientes con ProSalud Servicios Integrales:`,
      ...(equivBsLine ? [equivBsLine] : []),
      totalLine,
      ...noteLines,
      "Quedamos pendientes de su comprobante de pago. ¡Saludos!",
    ],
    () => [
      `Hola ${clientName}, por acá le recordamos el saldo pendiente en su cuenta de ProSalud:`,
      totalLine,
      ...noteLines,
      ...(equivBsLine ? [equivBsLine] : []),
      "Estamos disponibles por esta vía para coordinar el pago.",
    ],
    () => [
      `Cordial saludo ${clientName}. Le compartimos el corte de su estado de cuenta con ProSalud Servicios Integrales:`,
      ...noteLines,
      `Total adeudado: ${pendingUsdStr} efec. $ o ${pendingRefStr} ref.`,
      ...(equivBsLine ? [equivBsLine] : []),
      "Gracias por su atención y preferencia.",
    ],
    () => [
      `Qué tal ${clientName}, le escribimos de ProSalud para recordarle las notas abiertas en su cuenta:`,
      totalLine,
      ...(equivBsLine ? [equivBsLine] : []),
      ...noteLines,
      "Cuando guste nos indica cómo desea cancelar (efectivo $ o Bs.). ¡Gracias!",
    ],
    () => [
      `Estimado(a) ${clientName}, le remitimos su recordatorio de cobro correspondiente a ProSalud Servicios Integrales:`,
      ...noteLines,
      ...(equivBsLine ? [equivBsLine] : []),
      totalLine,
      "Quedamos atentos para registrar su pago apenas lo efectúe.",
    ],
    () => [
      `Hola ${clientName}, de parte de administración de ProSalud le enviamos el detalle de su saldo actual:`,
      totalLine,
      ...(equivBsLine ? [equivBsLine] : []),
      ...noteLines,
      "¡Muchas gracias por su puntualidad!",
    ],
    () => [
      `Buen día ${clientName}, le compartimos los montos y fechas de vencimiento pendientes en ProSalud Servicios Integrales:`,
      ...noteLines,
      totalLine,
      ...(equivBsLine ? [equivBsLine] : []),
      "Avísenos por aquí cualquier novedad para coordinar su pago. ¡Gracias!",
    ],
  ];

  const idx = pickVariantIndex(variantIndex);
  return variants[idx]().join("\n");
}

export function canSharePdfFile(file: File): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function openWhatsAppChat(phone: string, message?: string): string {
  const url = buildWhatsAppUrl(phone, message);
  window.open(url, "_blank", "noopener,noreferrer");
  return url;
}

export function resolvePublicDocUrl(
  publicSharePath: string | null | undefined
): string | null {
  if (!publicSharePath) return null;
  if (/^https?:\/\//i.test(publicSharePath)) return publicSharePath;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${publicSharePath.startsWith("/") ? "" : "/"}${publicSharePath}`;
  }
  return publicSharePath;
}

export function appendPublicDocUrlToMessage(
  message: string,
  publicSharePath: string | null | undefined
): string {
  const url = resolvePublicDocUrl(publicSharePath);
  if (!url || message.includes(url)) return message;
  return `${message}\nVer y descargar PDF: ${url}`;
}

export function isMobileUserAgent(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent ?? "");
}

// Flujo unificado:
// - Si hay enlace público firmado: abre directo wa.me con el mensaje y enlace (en móvil y escritorio, sin descargar el PDF automáticamente).
// - Sin enlace público: compartir nativo con PDF adjunto en móvil (8.5) o descarga + wa.me en escritorio (8.6).
export async function sharePdfViaWhatsApp({
  pdfUrl,
  cacheKey,
  filename,
  phone,
  message,
  shareTitle,
  publicSharePath,
}: {
  pdfUrl: string;
  cacheKey?: string;
  filename: string;
  phone: string | null | undefined;
  message: string | (() => string);
  shareTitle?: string;
  publicSharePath?: string | null;
}): Promise<SharePdfResult> {
  const normalizedPhone = resolveWhatsAppPhone(phone);
  if (!normalizedPhone) {
    return { status: "needs_phone" };
  }

  const normalizedFilename = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  const rawMessage = typeof message === "function" ? message() : message;
  const finalMessage = appendPublicDocUrlToMessage(rawMessage, publicSharePath);

  if (publicSharePath) {
    openWhatsAppChat(normalizedPhone, finalMessage);
    notify.success("Se abrió WhatsApp con el enlace del documento listo.");
    return { status: "opened_link", phone: normalizedPhone };
  }

  let blob: Blob;
  try {
    blob = await fetchPdfBlobCached(pdfUrl, cacheKey);
  } catch (err) {
    const errMessage =
      err instanceof Error && err.message
        ? err.message
        : "No se pudo preparar el PDF para compartir por WhatsApp.";
    notify.error(errMessage);
    return { status: "error", message: errMessage };
  }

  const pdfFile =
    typeof File !== "undefined"
      ? new File([blob], normalizedFilename, { type: "application/pdf" })
      : null;

  if (!publicSharePath && pdfFile && canSharePdfFile(pdfFile)) {
    try {
      await navigator.share({
        title: shareTitle ?? normalizedFilename,
        text: finalMessage,
        files: [pdfFile],
      });
      notify.success("Documento compartido. Selecciona el contacto en WhatsApp.");
      return { status: "shared_native", phone: normalizedPhone };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return { status: "cancelled" };
      }
      // Si el navegador falla al compartir archivo nativamente, continúa con la alternativa de escritorio (8.6)
    }
  }

  triggerPdfBlobDownload(blob, normalizedFilename);
  openWhatsAppChat(normalizedPhone, finalMessage);
  notify.info(
    publicSharePath
      ? `PDF ${normalizedFilename} descargado. Se abrió WhatsApp con el enlace y mensaje listos.`
      : `PDF ${normalizedFilename} descargado. Se abrió WhatsApp con el mensaje listo; adjunta el archivo en el chat.`
  );
  return { status: "opened_fallback", phone: normalizedPhone };
}
