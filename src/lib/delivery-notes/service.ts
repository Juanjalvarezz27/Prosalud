import type { DiscountType } from "../../generated/prisma/client.js";
import { recordAudit } from "../audit/logger.ts";
import { getActiveBcvRate } from "../bcv/service.ts";
import {
  addCaracasDays,
  formatCalendarDateIso,
  getCaracasCalendarDate,
} from "../dates.ts";
import {
  centsToDecimalString,
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "../money.ts";
import { prisma } from "../prisma.ts";
import { purgeExpiredQuotes } from "../quotes/queries.ts";
import {
  prepareValidatedQuote,
  type QuoteActor,
  type QuoteMutationPayload,
} from "../quotes/service.ts";
import type { CalculatedQuoteTotals } from "../quotes/totals.ts";
import { computeDeliveryNoteLineAllocations } from "./balances.ts";
import { getNextDeliveryNoteSequence } from "./sequence.ts";

export interface DirectDeliveryNotePayload {
  clientId: string;
  lines: QuoteMutationPayload["lines"];
  globalDiscount?: QuoteMutationPayload["globalDiscount"];
  notes?: string | null;
}

export interface ConvertQuotePayload {
  clientId?: string | null;
  confirmRateChange?: boolean;
  notes?: string | null;
}

export interface QuoteConversionPreview {
  quoteId: string;
  quoteNumber: string;
  clientId: string | null;
  clientActive: boolean;
  clientName: string;
  clientRif: string | null;
  rateChanged: boolean;
  quotedBcvRate: string;
  quotedBcvRateDate: string;
  quotedTotalBs: string;
  currentBcvRate: string;
  currentBcvRateDate: string;
  newTotalBs: string;
  totalRef: string;
  totalDivisas: string;
}

function normalizeNotesInput(raw?: string | null): ServiceResult<string | null> {
  if (raw === null || raw === undefined) return { ok: true, data: null };
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) return { ok: true, data: null };
  if (trimmed.length > 500) {
    return {
      ok: false,
      error: "Las observaciones no pueden superar los 500 caracteres (R18).",
      status: 400,
    };
  }
  return { ok: true, data: trimmed };
}

type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number; preview?: QuoteConversionPreview };

function computeDueDateIso(now: Date = new Date()): string {
  // R8 / R17: vencimiento a los 10 días calendario en hora de Caracas
  return formatCalendarDateIso(addCaracasDays(getCaracasCalendarDate(now), 10));
}

// Emite una nota de entrega directa con cliente formal obligatorio (6.2 / R4 / R8 / R10)
export async function createDirectDeliveryNote(
  payload: DirectDeliveryNotePayload,
  actor: QuoteActor
): Promise<ServiceResult<{ id: string; noteNumber: string }>> {
  const clientId = typeof payload.clientId === "string" ? payload.clientId.trim() : "";
  if (!clientId) {
    return {
      ok: false,
      error: "Toda nota de entrega requiere seleccionar un cliente registrado en el directorio.",
      status: 400,
    };
  }

  const notesCheck = normalizeNotesInput(payload.notes);
  if (!notesCheck.ok) return notesCheck;

  const prepared = await prepareValidatedQuote({
    clientId,
    lines: payload.lines,
    globalDiscount: payload.globalDiscount,
  });
  if (!prepared.ok) return prepared;

  const { client, bcvRateValue, bcvRateDate, preparedItems, globalDiscount, totals } =
    prepared.data;
  if (!client.id) {
    return {
      ok: false,
      error: "Toda nota de entrega requiere un cliente formal registrado.",
      status: 400,
    };
  }

  const allocations = computeDeliveryNoteLineAllocations(totals);
  const dueDate = computeDueDateIso();

  const created = await prisma.$transaction(async (tx) => {
    const seq = await getNextDeliveryNoteSequence(tx);

    const note = await tx.deliveryNote.create({
      data: {
        sequenceNumber: seq.sequenceNumber,
        noteNumber: seq.noteNumber,
        clientId: client.id,
        clientNameSnapshot: client.name,
        clientRifSnapshot: client.rif,
        clientAddressSnapshot: client.address,
        clientPhoneSnapshot: client.phone,
        bcvRateSnapshot: bcvRateValue,
        bcvRateDateSnapshot: bcvRateDate,
        discountType: globalDiscount?.type ?? null,
        discountValue: globalDiscount
          ? String(globalDiscount.value).replace(",", ".")
          : null,
        discountTotalRef: centsToDecimalString(totals.globalDiscountRefCents),
        subtotalRef: centsToDecimalString(totals.subtotalRefCents),
        subtotalDivisas: centsToDecimalString(totals.subtotalDivisasCents),
        totalRef: centsToDecimalString(totals.totalRefCents),
        totalDivisas: centsToDecimalString(totals.totalDivisasCents),
        totalBs: centsToDecimalString(totals.totalBsCents),
        pendingRefBalance: centsToDecimalString(totals.totalRefCents),
        status: "PENDING",
        dueDate,
        notes: notesCheck.data,
        createdById: actor.id,
        creatorNameSnapshot: actor.name,
        items: {
          create: preparedItems.map((item, idx) => ({
            lineOrder: item.lineOrder,
            productId: item.productId,
            descriptionSnapshot: item.descriptionSnapshot,
            quantity: item.quantity,
            priceDivisasSnapshot: item.priceDivisasSnapshot,
            priceRefSnapshot: item.priceRefSnapshot,
            discountType: item.discountType,
            discountValue: item.discountValue,
            discountLineRef: item.discountLineRef,
            totalRef: centsToDecimalString(allocations[idx].netRefCents),
            totalDivisas: centsToDecimalString(allocations[idx].netDivisasCents),
            pendingRefBalance: centsToDecimalString(allocations[idx].pendingRefCents),
          })),
        },
      },
      select: { id: true, noteNumber: true },
    });

    await recordAudit({
      tx,
      actor,
      action: "DELIVERY_NOTE_CREATED",
      entity: "DeliveryNote",
      entityId: note.id,
      detail: `Emitió Nota de Entrega N° ${note.noteNumber} para ${client.name}.`,
      metadata: {
        noteNumber: note.noteNumber,
        clientName: client.name,
        totalRef: centsToDecimalString(totals.totalRefCents),
      },
    });

    const hasLineDiscounts = totals.lines.some((l) => l.discountRefCents > 0n);
    if (totals.globalDiscountRefCents > 0n || hasLineDiscounts) {
      await recordAudit({
        tx,
        actor,
        action: "DISCOUNT_APPLIED",
        entity: "DeliveryNote",
        entityId: note.id,
        detail: `Descuento aplicado en Nota de Entrega N° ${note.noteNumber} (${client.name})`,
        metadata: {
          noteNumber: note.noteNumber,
          globalDiscountRef: centsToDecimalString(totals.globalDiscountRefCents),
          lineDiscountsCount: totals.lines.filter((l) => l.discountRefCents > 0n).length,
        },
      });
    }

    return note;
  });

  return { ok: true, data: created };
}

// Calcula vista previa de conversión con detección de cambio de tasa BCV (6.4 / S3)
export async function getQuoteConversionPreview(
  quoteId: string
): Promise<ServiceResult<QuoteConversionPreview>> {
  await purgeExpiredQuotes();

  const quote = await prisma.quote.findUnique({
    where: { id: quoteId },
    select: {
      id: true,
      quoteNumber: true,
      clientId: true,
      client: { select: { isActive: true } },
      clientNameSnapshot: true,
      clientRifSnapshot: true,
      bcvRateSnapshot: true,
      bcvRateDateSnapshot: true,
      totalRef: true,
      totalDivisas: true,
      totalBs: true,
      convertedAt: true,
      convertedToNoteNumber: true,
    },
  });

  if (!quote) {
    return {
      ok: false,
      error: "La cotización no existe o venció su vigencia de 7 días.",
      status: 404,
    };
  }

  if (quote.convertedAt) {
    return {
      ok: false,
      error: `Esta cotización ya fue convertida en Nota N° ${quote.convertedToNoteNumber ?? "—"} (R3 / R4).`,
      status: 409,
    };
  }

  const activeRate = await getActiveBcvRate();
  if (!activeRate) {
    return {
      ok: false,
      error: "No existe una tasa BCV registrada para emitir la nota de entrega.",
      status: 400,
    };
  }

  const quotedRateStr = quote.bcvRateSnapshot.toString();
  const currentRateStr = activeRate.rate.value;
  const rateChanged = parseRate(quotedRateStr) !== parseRate(currentRateStr);

  const totalRefCents = parseCents(quote.totalRef.toString());
  const newTotalBsCents =
    totalRefCents > 0n
      ? convertRefCentsToBsCents(totalRefCents, parseRate(currentRateStr))
      : 0n;

  const clientActive = Boolean(quote.clientId && quote.client?.isActive);

  return {
    ok: true,
    data: {
      quoteId: quote.id,
      quoteNumber: quote.quoteNumber,
      clientId: quote.clientId,
      clientActive,
      clientName: quote.clientNameSnapshot,
      clientRif: quote.clientRifSnapshot,
      rateChanged,
      quotedBcvRate: quotedRateStr,
      quotedBcvRateDate: quote.bcvRateDateSnapshot,
      quotedTotalBs: quote.totalBs.toString(),
      currentBcvRate: currentRateStr,
      currentBcvRateDate: activeRate.rate.effectiveDate,
      newTotalBs: centsToDecimalString(newTotalBsCents),
      totalRef: quote.totalRef.toString(),
      totalDivisas: quote.totalDivisas.toString(),
    },
  };
}

// Convierte una cotización vigente en nota de entrega conservando precios cotizados (6.3 / 6.4 / R4)
export async function convertQuoteToDeliveryNote(
  quoteId: string,
  payload: ConvertQuotePayload,
  actor: QuoteActor
): Promise<ServiceResult<{ id: string; noteNumber: string }>> {
  const previewResult = await getQuoteConversionPreview(quoteId);
  if (!previewResult.ok) return previewResult;

  const preview = previewResult.data;
  if (preview.rateChanged && payload.confirmRateChange === false) {
    return {
      ok: false,
      error: "La tasa BCV cambió desde la cotización. Confirma el nuevo monto en Bs. antes de emitir (S3).",
      status: 409,
      preview,
    };
  }

  const notesCheck = normalizeNotesInput(payload.notes);
  if (!notesCheck.ok) return notesCheck;

  const requestedClientId =
    typeof payload.clientId === "string" ? payload.clientId.trim() : "";
  const finalClientId = requestedClientId || preview.clientId || "";

  if (!finalClientId) {
    return {
      ok: false,
      error: "Debes seleccionar o registrar un cliente formal para emitir la nota de entrega.",
      status: 400,
    };
  }

  const targetClient = await prisma.client.findUnique({
    where: { id: finalClientId },
    select: {
      id: true,
      name: true,
      rif: true,
      address: true,
      phone: true,
      isActive: true,
    },
  });

  if (!targetClient || !targetClient.isActive) {
    return {
      ok: false,
      error: "El cliente seleccionado no existe o está inactivo.",
      status: 400,
    };
  }

  const dueDate = computeDueDateIso();

  try {
    const created = await prisma.$transaction(async (tx) => {
      const quote = await tx.quote.findUnique({
        where: { id: quoteId },
        include: { items: { orderBy: { lineOrder: "asc" } } },
      });

      if (!quote) {
        throw new Error("QUOTE_NOT_FOUND");
      }
      if (quote.convertedAt) {
        throw new Error(`ALREADY_CONVERTED:${quote.convertedToNoteNumber ?? ""}`);
      }

      const totalsForAllocation: CalculatedQuoteTotals = {
        lines: quote.items.map((item) => ({
          productId: item.productId ?? item.id,
          quantity: item.quantity,
          unitDivisasCents: parseCents(item.priceDivisasSnapshot.toString()),
          unitRefCents: parseCents(item.priceRefSnapshot.toString()),
          baseDivisasCents: 0n,
          baseRefCents: 0n,
          discountDivisasCents: 0n,
          discountRefCents: parseCents(item.discountLineRef.toString()),
          totalDivisasCents: parseCents(item.totalDivisas.toString()),
          totalRefCents: parseCents(item.totalRef.toString()),
        })),
        subtotalDivisasCents: parseCents(quote.subtotalDivisas.toString()),
        subtotalRefCents: parseCents(quote.subtotalRef.toString()),
        globalDiscountDivisasCents:
          parseCents(quote.subtotalDivisas.toString()) -
          parseCents(quote.totalDivisas.toString()),
        globalDiscountRefCents: parseCents(quote.discountTotalRef.toString()),
        totalDivisasCents: parseCents(quote.totalDivisas.toString()),
        totalRefCents: parseCents(quote.totalRef.toString()),
        totalBsCents: parseCents(preview.newTotalBs),
        rateScaled: parseRate(preview.currentBcvRate),
        isValidTotal: true,
      };

      const allocations = computeDeliveryNoteLineAllocations(totalsForAllocation);
      const seq = await getNextDeliveryNoteSequence(tx);

      // Bloqueo atómico para evitar doble conversión bajo concurrencia
      const lock = await tx.quote.updateMany({
        where: { id: quote.id, convertedAt: null },
        data: {
          convertedAt: new Date(),
          convertedToNoteNumber: seq.noteNumber,
        },
      });
      if (lock.count === 0) {
        throw new Error("ALREADY_CONVERTED:");
      }

      const clientSnapshot = {
        clientId: targetClient.id,
        clientNameSnapshot: targetClient.name,
        clientRifSnapshot: targetClient.rif,
        clientAddressSnapshot: targetClient.address,
        clientPhoneSnapshot: targetClient.phone,
      };

      const note = await tx.deliveryNote.create({
        data: {
          sequenceNumber: seq.sequenceNumber,
          noteNumber: seq.noteNumber,
          quoteId: quote.id,
          quoteNumberSnapshot: quote.quoteNumber,
          ...clientSnapshot,
          bcvRateSnapshot: preview.currentBcvRate,
          bcvRateDateSnapshot: preview.currentBcvRateDate,
          discountType: quote.discountType as DiscountType | null,
          discountValue: quote.discountValue ? quote.discountValue.toString() : null,
          discountTotalRef: quote.discountTotalRef.toString(),
          subtotalRef: quote.subtotalRef.toString(),
          subtotalDivisas: quote.subtotalDivisas.toString(),
          totalRef: quote.totalRef.toString(),
          totalDivisas: quote.totalDivisas.toString(),
          totalBs: preview.newTotalBs,
          pendingRefBalance: quote.totalRef.toString(),
          status: "PENDING",
          dueDate,
          notes: notesCheck.data,
          createdById: actor.id,
          creatorNameSnapshot: actor.name,
          items: {
            create: quote.items.map((item, idx) => ({
              lineOrder: item.lineOrder,
              productId: item.productId,
              descriptionSnapshot: item.descriptionSnapshot,
              quantity: item.quantity,
              priceDivisasSnapshot: item.priceDivisasSnapshot.toString(),
              priceRefSnapshot: item.priceRefSnapshot.toString(),
              discountType: item.discountType as DiscountType | null,
              discountValue: item.discountValue ? item.discountValue.toString() : null,
              discountLineRef: item.discountLineRef.toString(),
              totalRef: centsToDecimalString(allocations[idx].netRefCents),
              totalDivisas: centsToDecimalString(allocations[idx].netDivisasCents),
              pendingRefBalance: centsToDecimalString(allocations[idx].pendingRefCents),
            })),
          },
        },
        select: { id: true, noteNumber: true },
      });

      await tx.quote.update({
        where: { id: quote.id },
        data: { convertedToDeliveryNoteId: note.id },
      });

      await recordAudit({
        tx,
        actor,
        action: "QUOTE_CONVERTED",
        entity: "DeliveryNote",
        entityId: note.id,
        detail: `Convirtió ${quote.quoteNumber} en Nota de Entrega N° ${note.noteNumber}.`,
        metadata: {
          quoteId: quote.id,
          quoteNumber: quote.quoteNumber,
          noteNumber: note.noteNumber,
          rateChanged: preview.rateChanged,
        },
      });

      return note;
    });

    return { ok: true, data: created };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "QUOTE_NOT_FOUND") {
      return {
        ok: false,
        error: "La cotización no existe o venció su vigencia de 7 días.",
        status: 404,
      };
    }
    if (msg.startsWith("ALREADY_CONVERTED:")) {
      const existingNote = msg.split(":")[1];
      return {
        ok: false,
        error: existingNote
          ? `Esta cotización ya fue convertida en Nota N° ${existingNote} (R3 / R4).`
          : "Esta cotización ya fue convertida en nota de entrega (R3 / R4).",
        status: 409,
      };
    }
    return { ok: false, error: "Error al convertir cotización.", status: 500 };
  }
}

// Anula una nota de entrega con motivo obligatorio y auditoría (6.6 / R11 / R12)
export async function voidDeliveryNote(
  noteId: string,
  rawReason: string,
  actor: QuoteActor
): Promise<ServiceResult<{ id: string; noteNumber: string }>> {
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (reason.length < 5 || reason.length > 500) {
    return {
      ok: false,
      error: "Debes indicar un motivo de anulación entre 5 y 500 caracteres (R11 / R18).",
      status: 400,
    };
  }

  try {
    const voided = await prisma.$transaction(async (tx) => {
      const note = await tx.deliveryNote.findUnique({
        where: { id: noteId },
        select: {
          id: true,
          noteNumber: true,
          status: true,
          clientNameSnapshot: true,
        },
      });

      if (!note) throw new Error("NOTE_NOT_FOUND");
      if (note.status === "VOIDED") throw new Error("NOTE_ALREADY_VOIDED");

      const updated = await tx.deliveryNote.update({
        where: { id: note.id },
        data: {
          status: "VOIDED",
          voidedAt: new Date(),
          voidReason: reason,
          voidedById: actor.id,
          voidedByNameSnapshot: actor.name,
        },
        select: { id: true, noteNumber: true },
      });

      await recordAudit({
        tx,
        actor,
        action: "NOTE_VOIDED",
        entity: "DeliveryNote",
        entityId: updated.id,
        detail: `Anuló Nota de Entrega N° ${updated.noteNumber} (${note.clientNameSnapshot}). Motivo: ${reason}`,
        metadata: {
          noteNumber: updated.noteNumber,
          clientName: note.clientNameSnapshot,
          reason,
        },
      });

      return updated;
    });

    return { ok: true, data: voided };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "NOTE_NOT_FOUND") {
      return { ok: false, error: "La nota de entrega no existe.", status: 404 };
    }
    if (msg === "NOTE_ALREADY_VOIDED") {
      return {
        ok: false,
        error: "Esta nota de entrega ya fue anulada previamente.",
        status: 409,
      };
    }
    throw err;
  }
}
