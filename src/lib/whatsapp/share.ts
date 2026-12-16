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

// Resume el monto parcial en Bs. Foráneo cuando solo algunos productos del documento tienen tarifa foránea
export function buildPartialForaneoWhatsAppLabel(
  items: Array<{ description: string; totalRefForaneo?: number | null }>,
  bcvRate: number
): string | null {
  if (bcvRate <= 0) return null;
  const withForaneo = items.filter((i) => i.totalRefForaneo != null);
  if (withForaneo.length === 0 || withForaneo.length === items.length) return null;
  const refCents = withForaneo.reduce(
    (acc, i) => acc + parseCents(i.totalRefForaneo!.toFixed(2)),
    0n
  );
  const bsCents = convertRefCentsToBsCents(refCents, parseRate(bcvRate));
  const extra = withForaneo.length > 1 ? ` +${withForaneo.length - 1}` : "";
  return `${formatNumberVe(centsToNumber(bsCents))} Bs. _(${withForaneo.length}/${items.length} prod.: ${withForaneo[0].description}${extra})_`;
}

export interface QuoteWhatsAppMessageInput {
  quoteNumber: string;
  clientName: string;
  totalDivisas: number;
  totalBs: number;
  totalBsForaneo?: number | null;
  partialForaneoLabel?: string | null;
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
  totalBsForaneo?: number | null;
  partialForaneoLabel?: string | null;
  bcvRate: number;
  pendingRefBalance: number;
  pendingDivisas: number;
  paidBreakdown?: {
    mode: "CASH_USD" | "BS" | "MIXED";
    totalCashUsd: number;
    totalBs: number;
    usedForaneo?: boolean;
  } | null;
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
  totalBsForaneo,
  partialForaneoLabel,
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

  const idx = pickVariantIndex(variantIndex);
  const greetings = [
    `Hola *${clientName}*, le enviamos su cotización de *ProSalud Servicios Integrales*.`,
    `Buen día *${clientName}*. Por aquí le compartimos su presupuesto de *ProSalud Servicios Integrales*.`,
    `Saludos *${clientName}*, adjuntamos el resumen de su cotización solicitada a *ProSalud*.`,
    `Estimado(a) *${clientName}*, ya se encuentra lista su cotización de *ProSalud Servicios Integrales*.`,
    `Hola *${clientName}*, gracias por cotizar con *ProSalud Servicios Integrales*.`,
    `Qué tal *${clientName}*, le hacemos llegar su cotización de parte de *ProSalud*.`,
    `Cordial saludo *${clientName}*. Compartimos con usted su cotización de *ProSalud Servicios Integrales*.`,
    `Hola *${clientName}*, por acá le remitimos el presupuesto solicitado a *ProSalud*.`,
    `Buen día *${clientName}*, aquí tiene el detalle de su cotización de *ProSalud Servicios Integrales*.`,
    `Estimado(a) *${clientName}*, le enviamos los datos de su presupuesto de *ProSalud*.`,
  ];

  const greeting = greetings[idx % greetings.length];
  const details = [
    `*Cotización:* ${quoteNumber}`,
    `*Total en efectivo ($):* ${usdStr}`,
    `*Total en Bs.:* ${bsStr} _(Tasa BCV ${rateStr})_`,
    ...(totalBsForaneo != null && totalBsForaneo > 0
      ? [`*Total Bs. Foráneo:* ${formatNumberVe(totalBsForaneo)} Bs. _(Tasa BCV ${rateStr})_`]
      : partialForaneoLabel
        ? [`*Bs. Foráneo:* ${partialForaneoLabel}`]
        : []),
    ...(validLabel ? [`*Válida hasta:* ${validLabel}`] : []),
  ];

  const sections = [greeting, details.join("\n")];
  if (publicUrl) {
    sections.push(`*Ver / descargar PDF:*\n${publicUrl}`);
  }
  sections.push("Quedamos a su orden para cualquier consulta.");

  return sections.join("\n\n");
}

// 10 variaciones naturales para notas de entrega (pagadas, crédito y anuladas)
export function buildDeliveryNoteWhatsAppMessage({
  noteNumber,
  clientName,
  totalDivisas,
  totalBs,
  totalBsForaneo,
  partialForaneoLabel,
  bcvRate,
  pendingRefBalance,
  pendingDivisas,
  paidBreakdown,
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

  const greetings = [
    `Hola *${clientName}*, le enviamos el comprobante de su Nota de Entrega de *ProSalud Servicios Integrales*.`,
    `Buen día *${clientName}*. Compartimos los detalles de su Nota de Entrega emitida por *ProSalud Servicios Integrales*.`,
    `Saludos *${clientName}*, por aquí le remitimos su Nota de Entrega de *ProSalud*.`,
    `Estimado(a) *${clientName}*, ya tiene disponible su Nota de Entrega de *ProSalud Servicios Integrales*.`,
    `Hola *${clientName}*, gracias por su compra en *ProSalud Servicios Integrales*.`,
    `Qué tal *${clientName}*, le hacemos llegar su Nota de Entrega de *ProSalud*.`,
    `Cordial saludo *${clientName}*. Le compartimos su Nota de Entrega de *ProSalud Servicios Integrales*.`,
    `Hola *${clientName}*, de *ProSalud* le remitimos el comprobante de su Nota de Entrega.`,
    `Buen día *${clientName}*, aquí tiene el resumen de su Nota de Entrega de *ProSalud Servicios Integrales*.`,
    `Estimado(a) *${clientName}*, le enviamos los datos de su Nota de Entrega de *ProSalud*.`,
  ];

  const greeting = greetings[idx % greetings.length];
  const isPaidWithBreakdown = !hasBalance && Boolean(paidBreakdown);
  const details = isPaidWithBreakdown && paidBreakdown
    ? [
        `*Nota de Entrega:* N° ${noteNumber}`,
        paidBreakdown.mode === "CASH_USD"
          ? `*Total cancelado:* $${formatNumberVe(paidBreakdown.totalCashUsd)} _(Efectivo $)_`
          : paidBreakdown.mode === "BS"
            ? `*Total cancelado:* ${formatNumberVe(paidBreakdown.totalBs)} Bs. _(Tasa BCV ${rateStr})_`
            : `*Total cancelado:* $${formatNumberVe(paidBreakdown.totalCashUsd)} + ${formatNumberVe(paidBreakdown.totalBs)} Bs. _(Tasa BCV ${rateStr})_`,
        `*Estado:* Pagada`,
      ]
    : [
        `*Nota de Entrega:* N° ${noteNumber}`,
        `*Total en efectivo ($):* ${usdStr}`,
        `*Total en Bs.:* ${bsStr} _(Tasa BCV ${rateStr})_`,
        ...(totalBsForaneo != null && totalBsForaneo > 0
          ? [`*Total Bs. Foráneo:* ${formatNumberVe(totalBsForaneo)} Bs. _(Tasa BCV ${rateStr})_`]
          : partialForaneoLabel
            ? [`*Bs. Foráneo:* ${partialForaneoLabel}`]
            : []),
        hasBalance
          ? `*Saldo pendiente:* ${pendingUsdStr} efec. $ o ${pendingRefStr} ref. _(vence el ${dueLabel})_`
          : `*Estado:* Pagada`,
      ];

  const sections = [greeting, details.join("\n")];
  if (publicUrl) {
    sections.push(`*Ver / descargar PDF:*\n${publicUrl}`);
  }

  return sections.join("\n\n");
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

  const idx = pickVariantIndex(variantIndex);
  const greetings = [
    `Hola *${clientName}*, le recordamos su estado de cuenta pendiente con *ProSalud Servicios Integrales*.`,
    `Buen día *${clientName}*, de *ProSalud Servicios Integrales* le compartimos un recordatorio amable sobre su saldo pendiente.`,
    `Estimado(a) *${clientName}*, le enviamos el detalle actualizado de su cuenta por pagar en *ProSalud*.`,
    `Saludos *${clientName}*, le hacemos llegar el resumen de sus notas pendientes con *ProSalud Servicios Integrales*.`,
    `Hola *${clientName}*, por acá le recordamos el saldo pendiente en su cuenta de *ProSalud*.`,
    `Cordial saludo *${clientName}*. Le compartimos el corte de su estado de cuenta con *ProSalud Servicios Integrales*.`,
    `Qué tal *${clientName}*, le escribimos de *ProSalud* para recordarle las notas abiertas en su cuenta.`,
    `Estimado(a) *${clientName}*, le remitimos su recordatorio de cobro de *ProSalud Servicios Integrales*.`,
    `Hola *${clientName}*, de parte de administración de *ProSalud* le enviamos el detalle de su saldo actual.`,
    `Buen día *${clientName}*, le compartimos los montos y vencimientos pendientes en *ProSalud Servicios Integrales*.`,
  ];

  const greeting = greetings[idx % greetings.length];
  const summaryLines = [
    `*Saldo total pendiente:* ${pendingUsdStr} efec. $ o ${pendingRefStr} ref.`,
    ...(equivBsLine ? [`*${equivBsLine.split(":")[0]}:*${equivBsLine.split(":").slice(1).join(":")}`] : []),
  ];

  const sections = [greeting, summaryLines.join("\n")];
  if (noteLines.length > 0) {
    sections.push(`*Notas pendientes:*\n${noteLines.join("\n")}`);
  }
  sections.push("Quedamos atentos para coordinar su pago. ¡Gracias!");

  return sections.join("\n\n");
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
