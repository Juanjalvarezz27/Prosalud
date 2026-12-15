import type { DiscountType } from "../../generated/prisma/client.js";
import { getTargetBcvEffectiveDate } from "../bcv/dates.ts";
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
import {
  applyValidatedPaymentInTx,
  resolveInitialPaymentPayload,
  validateRegisterPaymentPayload,
  type InitialPaymentPayload,
} from "../payments/service.ts";
import { prisma } from "../prisma.ts";
import { getExpiredQuotesCutoffUtc } from "../quotes/queries.ts";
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
  initialPayment?: InitialPaymentPayload | null;
}

export interface ConvertQuotePayload {
  clientId?: string | null;
  confirmRateChange?: boolean;
  notes?: string | null;
  initialPayment?: InitialPaymentPayload | null;
}

export interface DeliveryNoteEmissionResult {
  id: string;
  noteNumber: string;
  status: "PENDING" | "PAID";
  pendingRefBalance: string;
  paymentTerm: "CONTADO" | "CREDITO";
  dueDate: string;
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
  quotedTotalBsForaneo: string | null;
  currentBcvRate: string;
  currentBcvRateDate: string;
  newTotalBs: string;
  totalRef: string;
  totalDivisas: string;
  totalRefForaneo: string | null;
  newTotalBsForaneo: string | null;
  partialForaneo: {
    count: number;
    totalItems: number;
    totalRef: string;
    totalBs: string;
    firstProductName: string;
  } | null;
  lines: Array<{
    description: string;
    totalRef: string;
    totalDivisas: string;
    totalRefForaneo: string | null;
  }>;
}

function normalizeNotesInput(raw?: string | null): ServiceResult<string | null> {
  if (raw === null || raw === undefined) return { ok: true, data: null };
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) return { ok: true, data: null };
  if (trimmed.length > 500) {
    return {
      ok: false,
      error: "Las observaciones no pueden superar los 500 caracteres.",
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

// Emite una nota de entrega directa con cliente formal obligatorio y pago opcional al emitir (6.2 / 7.6 / R4 / R8 / R10)
export async function createDirectDeliveryNote(
  payload: DirectDeliveryNotePayload,
  actor: QuoteActor,
  options?: { issuedAt?: Date }
): Promise<ServiceResult<DeliveryNoteEmissionResult>> {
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

  const initialPayment = payload.initialPayment ?? null;
  if (initialPayment) {
    const dummyIds = preparedItems.map((_, idx) => `idx_${idx}`);
    const resolvedPreview = resolveInitialPaymentPayload(initialPayment, dummyIds);
    if (!resolvedPreview.ok) {
      return { ok: false, error: resolvedPreview.error, status: 400 };
    }
    const validatedPreview = validateRegisterPaymentPayload(resolvedPreview.data);
    if (!validatedPreview.ok) {
      return { ok: false, error: validatedPreview.error, status: 400 };
    }
  }

  const allocations = computeDeliveryNoteLineAllocations(totals);
  const emissionNow = options?.issuedAt ?? new Date();
  const dueDate = computeDueDateIso(emissionNow);

  try {
    const created = await prisma.$transaction(async (tx) => {
      if (!client.id) {
        throw new Error("CLIENT_INACTIVE");
      }
      const latestClient = await tx.client.findUnique({
        where: { id: client.id },
        select: {
          id: true,
          name: true,
          rif: true,
          address: true,
          phone: true,
          isActive: true,
        },
      });
      if (!latestClient || !latestClient.isActive) {
        throw new Error("CLIENT_INACTIVE");
      }

      const seq = await getNextDeliveryNoteSequence(tx);

      const note = await tx.deliveryNote.create({
        data: {
          sequenceNumber: seq.sequenceNumber,
          noteNumber: seq.noteNumber,
          clientId: latestClient.id,
          clientNameSnapshot: latestClient.name,
          clientRifSnapshot: latestClient.rif,
          clientAddressSnapshot: latestClient.address,
          clientPhoneSnapshot: latestClient.phone,
          bcvRateSnapshot: bcvRateValue,
          bcvRateDateSnapshot: bcvRateDate,
          discountType: globalDiscount?.type ?? null,
          discountValue: globalDiscount
            ? String(globalDiscount.value).replace(",", ".")
            : null,
          discountTotalRef: centsToDecimalString(totals.globalDiscountRefCents),
          subtotalRef: centsToDecimalString(totals.subtotalRefCents),
          subtotalDivisas: centsToDecimalString(totals.subtotalDivisasCents),
          subtotalRefForaneo:
            totals.subtotalForaneoCents !== null
              ? centsToDecimalString(totals.subtotalForaneoCents)
              : null,
          totalRef: centsToDecimalString(totals.totalRefCents),
          totalDivisas: centsToDecimalString(totals.totalDivisasCents),
          totalBs: centsToDecimalString(totals.totalBsCents),
          totalRefForaneo:
            totals.totalForaneoCents !== null
              ? centsToDecimalString(totals.totalForaneoCents)
              : null,
          totalBsForaneo:
            totals.totalBsForaneoCents !== null
              ? centsToDecimalString(totals.totalBsForaneoCents)
              : null,
          pendingRefBalance: centsToDecimalString(totals.totalRefCents),
          status: "PENDING",
          dueDate,
          issuedAt: emissionNow,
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
              priceRefForaneoSnapshot: item.priceRefForaneoSnapshot,
              discountType: item.discountType,
              discountValue: item.discountValue,
              discountLineRef: item.discountLineRef,
              totalRef: centsToDecimalString(allocations[idx].netRefCents),
              totalDivisas: centsToDecimalString(allocations[idx].netDivisasCents),
              totalRefForaneo:
                allocations[idx].netForaneoCents !== null
                  ? centsToDecimalString(allocations[idx].netForaneoCents)
                  : null,
              pendingRefBalance: centsToDecimalString(allocations[idx].pendingRefCents),
            })),
          },
        },
        select: {
          id: true,
          noteNumber: true,
          pendingRefBalance: true,
          items: { orderBy: { lineOrder: "asc" }, select: { id: true } },
        },
      });

      if (initialPayment) {
        const orderedIds = note.items.map((item) => item.id);
        const resolved = resolveInitialPaymentPayload(initialPayment, orderedIds);
        if (!resolved.ok) throw new Error(`CALC_ERROR:${resolved.error}`);
        const validated = validateRegisterPaymentPayload(resolved.data);
        if (!validated.ok) throw new Error(`CALC_ERROR:${validated.error}`);

        const paymentRes = await applyValidatedPaymentInTx({
          tx,
          noteId: note.id,
          validated: validated.data,
          bcvRateValue,
          bcvRateDate,
          actor,
          paidAt: emissionNow,
        });

        return {
          id: note.id,
          noteNumber: note.noteNumber,
          status: paymentRes.status,
          pendingRefBalance: paymentRes.newPendingRefBalance,
          paymentTerm: (paymentRes.status === "PAID" ? "CONTADO" : "CREDITO") as
            | "CONTADO"
            | "CREDITO",
          dueDate,
        };
      }

      return {
        id: note.id,
        noteNumber: note.noteNumber,
        status: "PENDING" as const,
        pendingRefBalance: note.pendingRefBalance.toString(),
        paymentTerm: "CREDITO" as const,
        dueDate,
      };
    });

    return { ok: true, data: created };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "CLIENT_INACTIVE") {
      return {
        ok: false,
        error: "El cliente seleccionado no existe o está inactivo.",
        status: 400,
      };
    }
    if (msg === "RATE_CHANGED_CONCURRENTLY") {
      return {
        ok: false,
        error: "La tasa BCV cambió durante la emisión. Confirma nuevamente el monto en Bs.",
        status: 409,
      };
    }
    if (msg.startsWith("CALC_ERROR:")) {
      return { ok: false, error: msg.slice("CALC_ERROR:".length), status: 400 };
    }
    throw err;
  }
}

// Calcula vista previa de conversión con detección de cambio de tasa BCV (6.4 / S3)
export async function getQuoteConversionPreview(
  quoteId: string
): Promise<ServiceResult<QuoteConversionPreview>> {
  const now = new Date();
  const cutoffStartUtc = getExpiredQuotesCutoffUtc(now);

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
      subtotalRef: true,
      subtotalDivisas: true,
      subtotalRefForaneo: true,
      discountTotalRef: true,
      totalRef: true,
      totalDivisas: true,
      totalBs: true,
      totalRefForaneo: true,
      totalBsForaneo: true,
      createdAt: true,
      convertedAt: true,
      convertedToNoteNumber: true,
      items: {
        orderBy: { lineOrder: "asc" },
        select: {
          productId: true,
          descriptionSnapshot: true,
          quantity: true,
          priceDivisasSnapshot: true,
          priceRefSnapshot: true,
          priceRefForaneoSnapshot: true,
          discountLineRef: true,
          totalRef: true,
          totalDivisas: true,
          totalRefForaneo: true,
        },
      },
    },
  });

  if (!quote || (!quote.convertedAt && quote.createdAt < cutoffStartUtc)) {
    return {
      ok: false,
      error: "La cotización no existe o venció su vigencia de 7 días.",
      status: 404,
    };
  }

  if (quote.convertedAt) {
    return {
      ok: false,
      error: `Esta cotización ya fue convertida en Nota N° ${quote.convertedToNoteNumber ?? "—"}.`,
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

  const totalRefForaneoCents =
    quote.totalRefForaneo !== null
      ? parseCents(quote.totalRefForaneo.toString())
      : null;
  const newTotalBsForaneoCents =
    totalRefForaneoCents !== null
      ? totalRefForaneoCents > 0n
        ? convertRefCentsToBsCents(totalRefForaneoCents, parseRate(currentRateStr))
        : 0n
      : null;

  const hasCompleteForaneo =
    quote.subtotalRefForaneo !== null &&
    quote.totalRefForaneo !== null &&
    quote.items.every((item) => item.totalRefForaneo !== null);

  const clientActive = Boolean(quote.clientId && quote.client?.isActive);
  const allocations = computeDeliveryNoteLineAllocations({
    lines: quote.items.map((item, idx) => ({
      productId: item.productId ?? `line_${idx}`,
      quantity: item.quantity,
      unitDivisasCents: parseCents(item.priceDivisasSnapshot.toString()),
      unitRefCents: parseCents(item.priceRefSnapshot.toString()),
      unitForaneoCents:
        item.priceRefForaneoSnapshot !== null
          ? parseCents(item.priceRefForaneoSnapshot.toString())
          : null,
      baseDivisasCents: 0n,
      baseRefCents: 0n,
      baseForaneoCents: null,
      discountDivisasCents: 0n,
      discountRefCents: parseCents(item.discountLineRef.toString()),
      discountForaneoCents: null,
      totalDivisasCents: parseCents(item.totalDivisas.toString()),
      totalRefCents: parseCents(item.totalRef.toString()),
      totalForaneoCents:
        item.totalRefForaneo !== null
          ? parseCents(item.totalRefForaneo.toString())
          : null,
    })),
    subtotalDivisasCents: parseCents(quote.subtotalDivisas.toString()),
    subtotalRefCents: parseCents(quote.subtotalRef.toString()),
    subtotalForaneoCents:
      quote.subtotalRefForaneo !== null
        ? parseCents(quote.subtotalRefForaneo.toString())
        : null,
    globalDiscountDivisasCents:
      parseCents(quote.subtotalDivisas.toString()) -
      parseCents(quote.totalDivisas.toString()),
    globalDiscountRefCents: parseCents(quote.discountTotalRef.toString()),
    globalDiscountForaneoCents:
      hasCompleteForaneo &&
      quote.subtotalRefForaneo !== null &&
      quote.totalRefForaneo !== null
        ? parseCents(quote.subtotalRefForaneo.toString()) -
          parseCents(quote.totalRefForaneo.toString())
        : null,
    totalDivisasCents: parseCents(quote.totalDivisas.toString()),
    totalRefCents: totalRefCents,
    totalForaneoCents: totalRefForaneoCents,
    totalBsCents: newTotalBsCents,
    totalBsForaneoCents: newTotalBsForaneoCents,
    hasCompleteForaneo,
    missingForaneoCount: quote.items.filter((i) => i.totalRefForaneo === null).length,
    rateScaled: parseRate(currentRateStr),
    isValidTotal: true,
  });

  const foraneoItems = quote.items.filter((i) => i.totalRefForaneo !== null);
  let partialForaneo: QuoteConversionPreview["partialForaneo"] = null;
  if (quote.totalRefForaneo === null && foraneoItems.length > 0) {
    const partialRefCents = foraneoItems.reduce(
      (acc, i) => acc + parseCents(i.totalRefForaneo!.toString()),
      0n
    );
    const partialBsCents =
      partialRefCents > 0n
        ? convertRefCentsToBsCents(partialRefCents, parseRate(currentRateStr))
        : 0n;
    partialForaneo = {
      count: foraneoItems.length,
      totalItems: quote.items.length,
      totalRef: centsToDecimalString(partialRefCents),
      totalBs: centsToDecimalString(partialBsCents),
      firstProductName: foraneoItems[0].descriptionSnapshot,
    };
  }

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
      quotedTotalBsForaneo:
        quote.totalBsForaneo !== null ? quote.totalBsForaneo.toString() : null,
      currentBcvRate: currentRateStr,
      currentBcvRateDate: activeRate.rate.effectiveDate,
      newTotalBs: centsToDecimalString(newTotalBsCents),
      totalRef: quote.totalRef.toString(),
      totalDivisas: quote.totalDivisas.toString(),
      totalRefForaneo:
        quote.totalRefForaneo !== null ? quote.totalRefForaneo.toString() : null,
      newTotalBsForaneo:
        newTotalBsForaneoCents !== null
          ? centsToDecimalString(newTotalBsForaneoCents)
          : null,
      partialForaneo,
      lines: quote.items.map((item, idx) => ({
        description: item.descriptionSnapshot,
        totalRef: centsToDecimalString(allocations[idx].netRefCents),
        totalDivisas: centsToDecimalString(allocations[idx].netDivisasCents),
        totalRefForaneo:
          allocations[idx].netForaneoCents !== null
            ? centsToDecimalString(allocations[idx].netForaneoCents)
            : null,
      })),
    },
  };
}

// Convierte una cotización vigente en nota de entrega conservando precios cotizados y pago opcional al emitir (6.3 / 6.4 / 7.6 / R4)
export async function convertQuoteToDeliveryNote(
  quoteId: string,
  payload: ConvertQuotePayload,
  actor: QuoteActor,
  options?: { issuedAt?: Date }
): Promise<ServiceResult<DeliveryNoteEmissionResult>> {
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

  const initialPayment = payload.initialPayment ?? null;
  if (initialPayment) {
    const resolvedPreview = resolveInitialPaymentPayload(
      initialPayment,
      Array.from({ length: preview.lines.length }, (_, idx) => `idx_${idx}`)
    );
    if (!resolvedPreview.ok) {
      return { ok: false, error: resolvedPreview.error, status: 400 };
    }
    const validatedPreview = validateRegisterPaymentPayload(resolvedPreview.data);
    if (!validatedPreview.ok) {
      return { ok: false, error: validatedPreview.error, status: 400 };
    }
  }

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

  const emissionNow = options?.issuedAt ?? new Date();
  const dueDate = computeDueDateIso(emissionNow);
  const targetEffectiveDate = getTargetBcvEffectiveDate(emissionNow);

  try {
    const created = await prisma.$transaction(async (tx) => {
      // Lock exclusivo sobre la cotización antes de tomar la secuencia global de notas
      await tx.$queryRaw`SELECT "id" FROM "Quote" WHERE "id" = ${quoteId} FOR UPDATE`;

      const [quote, latestClient, latestRate] = await Promise.all([
        tx.quote.findUnique({
          where: { id: quoteId },
          include: { items: { orderBy: { lineOrder: "asc" } } },
        }),
        tx.client.findUnique({
          where: { id: finalClientId },
          select: {
            id: true,
            name: true,
            rif: true,
            address: true,
            phone: true,
            isActive: true,
          },
        }),
        tx.bcvRate.findFirst({
          where: { effectiveDate: { lte: targetEffectiveDate } },
          orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
          select: { value: true, effectiveDate: true },
        }),
      ]);

      if (!quote) {
        throw new Error("QUOTE_NOT_FOUND");
      }
      if (quote.convertedAt) {
        throw new Error(`ALREADY_CONVERTED:${quote.convertedToNoteNumber ?? ""}`);
      }
      if (!latestClient || !latestClient.isActive) {
        throw new Error("CLIENT_INACTIVE");
      }

      const activeRateValue = latestRate?.value.toString() ?? preview.currentBcvRate;
      const activeRateDate = latestRate?.effectiveDate ?? preview.currentBcvRateDate;
      const activeRateScaled = parseRate(activeRateValue);
      const previewRateScaled = parseRate(preview.currentBcvRate);
      const rateChangedInTx = activeRateScaled !== previewRateScaled;
      if (rateChangedInTx && payload.confirmRateChange === false) {
        throw new Error("RATE_CHANGED_CONCURRENTLY");
      }

      const totalBsCents = !rateChangedInTx
        ? parseCents(preview.newTotalBs)
        : (parseCents(quote.totalRef.toString()) * activeRateScaled + 50_000_000n) /
          100_000_000n;
      const totalBsStr = centsToDecimalString(totalBsCents);

      const totalBsForaneoCents =
        quote.totalRefForaneo !== null
          ? !rateChangedInTx && preview.newTotalBsForaneo !== null
            ? parseCents(preview.newTotalBsForaneo)
            : convertRefCentsToBsCents(
                parseCents(quote.totalRefForaneo.toString()),
                activeRateScaled
              )
          : null;
      const totalBsForaneoStr =
        totalBsForaneoCents !== null
          ? centsToDecimalString(totalBsForaneoCents)
          : null;
      const hasCompleteForaneo =
        quote.subtotalRefForaneo !== null &&
        quote.totalRefForaneo !== null &&
        quote.items.every((item) => item.totalRefForaneo !== null);

      const totalsForAllocation: CalculatedQuoteTotals = {
        lines: quote.items.map((item) => ({
          productId: item.productId ?? item.id,
          quantity: item.quantity,
          unitDivisasCents: parseCents(item.priceDivisasSnapshot.toString()),
          unitRefCents: parseCents(item.priceRefSnapshot.toString()),
          unitForaneoCents:
            item.priceRefForaneoSnapshot !== null
              ? parseCents(item.priceRefForaneoSnapshot.toString())
              : null,
          baseDivisasCents: 0n,
          baseRefCents: 0n,
          baseForaneoCents: null,
          discountDivisasCents: 0n,
          discountRefCents: parseCents(item.discountLineRef.toString()),
          discountForaneoCents: null,
          totalDivisasCents: parseCents(item.totalDivisas.toString()),
          totalRefCents: parseCents(item.totalRef.toString()),
          totalForaneoCents:
            item.totalRefForaneo !== null
              ? parseCents(item.totalRefForaneo.toString())
              : null,
        })),
        subtotalDivisasCents: parseCents(quote.subtotalDivisas.toString()),
        subtotalRefCents: parseCents(quote.subtotalRef.toString()),
        subtotalForaneoCents:
          quote.subtotalRefForaneo !== null
            ? parseCents(quote.subtotalRefForaneo.toString())
            : null,
        globalDiscountDivisasCents:
          parseCents(quote.subtotalDivisas.toString()) -
          parseCents(quote.totalDivisas.toString()),
        globalDiscountRefCents: parseCents(quote.discountTotalRef.toString()),
        globalDiscountForaneoCents:
          hasCompleteForaneo &&
          quote.subtotalRefForaneo !== null &&
          quote.totalRefForaneo !== null
            ? parseCents(quote.subtotalRefForaneo.toString()) -
              parseCents(quote.totalRefForaneo.toString())
            : null,
        totalDivisasCents: parseCents(quote.totalDivisas.toString()),
        totalRefCents: parseCents(quote.totalRef.toString()),
        totalForaneoCents:
          quote.totalRefForaneo !== null
            ? parseCents(quote.totalRefForaneo.toString())
            : null,
        totalBsCents,
        totalBsForaneoCents,
        hasCompleteForaneo,
        missingForaneoCount: quote.items.filter(
          (item) => item.totalRefForaneo === null
        ).length,
        rateScaled: activeRateScaled,
        isValidTotal: true,
      };

      const allocations = computeDeliveryNoteLineAllocations(totalsForAllocation);
      const seq = await getNextDeliveryNoteSequence(tx);

      // Bloqueo atómico para evitar doble conversión bajo concurrencia
      const lock = await tx.quote.updateMany({
        where: { id: quote.id, convertedAt: null },
        data: {
          convertedAt: emissionNow,
          convertedToNoteNumber: seq.noteNumber,
        },
      });
      if (lock.count === 0) {
        throw new Error("ALREADY_CONVERTED:");
      }

      const clientSnapshot = {
        clientId: latestClient.id,
        clientNameSnapshot: latestClient.name,
        clientRifSnapshot: latestClient.rif,
        clientAddressSnapshot: latestClient.address,
        clientPhoneSnapshot: latestClient.phone,
      };

      const note = await tx.deliveryNote.create({
        data: {
          sequenceNumber: seq.sequenceNumber,
          noteNumber: seq.noteNumber,
          quoteId: quote.id,
          quoteNumberSnapshot: quote.quoteNumber,
          ...clientSnapshot,
          bcvRateSnapshot: activeRateValue,
          bcvRateDateSnapshot: activeRateDate,
          discountType: quote.discountType as DiscountType | null,
          discountValue: quote.discountValue ? quote.discountValue.toString() : null,
          discountTotalRef: quote.discountTotalRef.toString(),
          subtotalRef: quote.subtotalRef.toString(),
          subtotalDivisas: quote.subtotalDivisas.toString(),
          subtotalRefForaneo:
            quote.subtotalRefForaneo !== null
              ? quote.subtotalRefForaneo.toString()
              : null,
          totalRef: quote.totalRef.toString(),
          totalDivisas: quote.totalDivisas.toString(),
          totalBs: totalBsStr,
          totalRefForaneo:
            quote.totalRefForaneo !== null ? quote.totalRefForaneo.toString() : null,
          totalBsForaneo: totalBsForaneoStr,
          pendingRefBalance: quote.totalRef.toString(),
          status: "PENDING",
          dueDate,
          issuedAt: emissionNow,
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
              priceRefForaneoSnapshot:
                item.priceRefForaneoSnapshot !== null
                  ? item.priceRefForaneoSnapshot.toString()
                  : null,
              discountType: item.discountType as DiscountType | null,
              discountValue: item.discountValue ? item.discountValue.toString() : null,
              discountLineRef: item.discountLineRef.toString(),
              totalRef: centsToDecimalString(allocations[idx].netRefCents),
              totalDivisas: centsToDecimalString(allocations[idx].netDivisasCents),
              totalRefForaneo:
                allocations[idx].netForaneoCents !== null
                  ? centsToDecimalString(allocations[idx].netForaneoCents)
                  : null,
              pendingRefBalance: centsToDecimalString(allocations[idx].pendingRefCents),
            })),
          },
        },
        select: {
          id: true,
          noteNumber: true,
          pendingRefBalance: true,
          items: { orderBy: { lineOrder: "asc" }, select: { id: true } },
        },
      });

      await tx.quote.update({
        where: { id: quote.id },
        data: { convertedToDeliveryNoteId: note.id },
      });

      if (initialPayment) {
        const orderedIds = note.items.map((item) => item.id);
        const resolved = resolveInitialPaymentPayload(initialPayment, orderedIds);
        if (!resolved.ok) throw new Error(`CALC_ERROR:${resolved.error}`);
        const validated = validateRegisterPaymentPayload(resolved.data);
        if (!validated.ok) throw new Error(`CALC_ERROR:${validated.error}`);

        const paymentRes = await applyValidatedPaymentInTx({
          tx,
          noteId: note.id,
          validated: validated.data,
          bcvRateValue: activeRateValue,
          bcvRateDate: activeRateDate,
          actor,
          paidAt: emissionNow,
        });

        return {
          id: note.id,
          noteNumber: note.noteNumber,
          status: paymentRes.status,
          pendingRefBalance: paymentRes.newPendingRefBalance,
          paymentTerm: (paymentRes.status === "PAID" ? "CONTADO" : "CREDITO") as
            | "CONTADO"
            | "CREDITO",
          dueDate,
        };
      }

      return {
        id: note.id,
        noteNumber: note.noteNumber,
        status: "PENDING" as const,
        pendingRefBalance: note.pendingRefBalance.toString(),
        paymentTerm: "CREDITO" as const,
        dueDate,
      };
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
          ? `Esta cotización ya fue convertida en Nota N° ${existingNote}.`
          : "Esta cotización ya fue convertida en nota de entrega.",
        status: 409,
      };
    }
    if (msg === "CLIENT_INACTIVE") {
      return {
        ok: false,
        error: "El cliente seleccionado no existe o está inactivo.",
        status: 400,
      };
    }
    if (msg === "RATE_CHANGED_CONCURRENTLY") {
      return {
        ok: false,
        error: "La tasa BCV cambió durante la emisión. Confirma nuevamente el monto en Bs.",
        status: 409,
      };
    }
    if (msg.startsWith("CALC_ERROR:")) {
      return {
        ok: false,
        error: msg.slice("CALC_ERROR:".length),
        status: 400,
      };
    }
    console.error(
      "[delivery-notes/convert] Error inesperado:",
      err instanceof Error ? err.message : "unknown"
    );
    return { ok: false, error: "Error al convertir cotización.", status: 500 };
  }
}

// Anula una nota de entrega con motivo obligatorio (6.6 / R11 / R12)
export async function voidDeliveryNote(
  noteId: string,
  rawReason: string,
  actor: QuoteActor
): Promise<ServiceResult<{ id: string; noteNumber: string }>> {
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";
  if (reason.length < 5 || reason.length > 500) {
    return {
      ok: false,
      error: "Debes indicar un motivo de anulación entre 5 y 500 caracteres.",
      status: 400,
    };
  }

  try {
    const voided = await prisma.$transaction(async (tx) => {
      // Lock exclusivo para serializar anulaciones con cobros concurrentes
      const locked = await tx.$queryRaw<
        Array<{ id: string; noteNumber: string; status: string; pendingRefBalance: string }>
      >`SELECT "id", "noteNumber", "status", "pendingRefBalance"::text AS "pendingRefBalance" FROM "DeliveryNote" WHERE "id" = ${noteId} FOR UPDATE`;

      const note = locked[0];
      if (!note) throw new Error("NOTE_NOT_FOUND");
      if (note.status === "VOIDED") throw new Error("NOTE_ALREADY_VOIDED");
      if (note.status === "PAID" || Number(note.pendingRefBalance) <= 0) {
        throw new Error("NOTE_ALREADY_PAID");
      }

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
    if (msg === "NOTE_ALREADY_PAID") {
      return {
        ok: false,
        error: "No se puede anular una nota de entrega ya pagada en su totalidad.",
        status: 409,
      };
    }
    throw err;
  }
}
