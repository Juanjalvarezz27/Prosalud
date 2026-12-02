import type { PaymentMethodType, PaymentMode } from "../../generated/prisma/client.js";
import { getActiveBcvRate } from "../bcv/service.ts";
import { centsToDecimalString, parseCents, parseRate } from "../money.ts";
import { prisma } from "../prisma.ts";
import type { QuoteActor } from "../quotes/service.ts";
import {
  calculatePaymentAllocation,
  type PaymentAllocationInput,
} from "./calculator.ts";
import {
  validatePaymentMethods,
  type RawPaymentMethodEntry,
} from "./validation.ts";

export interface RegisterPaymentPayload {
  mode: PaymentMode;
  methods: RawPaymentMethodEntry[];
  cashUsdLineIds?: string[];
  bsLineIds?: string[];
  selectedCashLineIds?: string[];
}

export interface PaymentHistoryItem {
  id: string;
  mode: PaymentMode;
  bcvRate: number;
  bcvRateDate: string;
  totalCashUsd: number;
  totalBs: number;
  totalRefCanceled: number;
  paidAt: string;
  creatorName: string;
  methods: Array<{
    id: string;
    method: PaymentMethodType;
    amount: number;
    reference: string | null;
  }>;
}

type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

const MAX_LINE_IDS = 200;

function parseOptionalLineIdArray(
  raw: unknown,
  label: string
): { ok: true; ids: string[] | undefined } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, ids: undefined };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: `El listado ${label} tiene un formato inválido.` };
  }
  if (raw.length > MAX_LINE_IDS) {
    return {
      ok: false,
      error: `El listado ${label} supera el máximo de ${MAX_LINE_IDS} líneas.`,
    };
  }
  const ids: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || item.trim() === "") {
      return { ok: false, error: `Identificador de línea inválido en ${label}.` };
    }
    ids.push(item.trim());
  }
  return { ok: true, ids };
}

// Registra un pago de forma atómica con lock de fila anti-sobrepago (7.2 / 7.10 / R6 / R7 / R16)
export async function registerDeliveryNotePayment(
  noteId: string,
  payload: RegisterPaymentPayload,
  actor: QuoteActor
): Promise<
  ServiceResult<{
    paymentId: string;
    newPendingRefBalance: string;
    status: "PENDING" | "PAID";
  }>
> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Cuerpo de solicitud inválido.", status: 400 };
  }
  if (payload.mode !== "BY_PRODUCTS" && payload.mode !== "BY_AMOUNT") {
    return { ok: false, error: "Modo de pago inválido.", status: 400 };
  }

  const cashLineIdsCheck = parseOptionalLineIdArray(payload.cashUsdLineIds, "de productos en divisas");
  if (!cashLineIdsCheck.ok) {
    return { ok: false, error: cashLineIdsCheck.error, status: 400 };
  }
  const bsLineIdsCheck = parseOptionalLineIdArray(payload.bsLineIds, "de productos en Bs.");
  if (!bsLineIdsCheck.ok) {
    return { ok: false, error: bsLineIdsCheck.error, status: 400 };
  }
  const selectedCashCheck = parseOptionalLineIdArray(
    payload.selectedCashLineIds,
    "de selección de efectivo"
  );
  if (!selectedCashCheck.ok) {
    return { ok: false, error: selectedCashCheck.error, status: 400 };
  }

  const methodsCheck = validatePaymentMethods(payload.methods);
  if (!methodsCheck.ok) {
    return { ok: false, error: methodsCheck.error, status: 400 };
  }

  const activeRate = await getActiveBcvRate();
  if (!activeRate) {
    return {
      ok: false,
      error: "No existe una tasa BCV registrada para procesar el pago.",
      status: 400,
    };
  }

  const rateScaled = parseRate(activeRate.rate.value);

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock exclusivo sobre la nota para serializar pagos concurrentes (7.10)
      const locked = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "DeliveryNote" WHERE "id" = $1 FOR UPDATE`,
        noteId
      );
      if (locked.length === 0) {
        throw new Error("NOTE_NOT_FOUND");
      }

      const note = await tx.deliveryNote.findUnique({
        where: { id: noteId },
        include: {
          items: { orderBy: { lineOrder: "asc" } },
        },
      });
      if (!note) throw new Error("NOTE_NOT_FOUND");
      if (note.status === "VOIDED") throw new Error("NOTE_VOIDED");

      const currentPending = parseCents(note.pendingRefBalance.toString());
      if (currentPending <= 0n) throw new Error("NOTE_ALREADY_PAID");

      const calcInput: PaymentAllocationInput =
        payload.mode === "BY_PRODUCTS"
          ? {
              mode: "BY_PRODUCTS",
              cashUsdLineIds: cashLineIdsCheck.ids ?? [],
              bsLineIds: bsLineIdsCheck.ids,
              bsCents:
                !bsLineIdsCheck.ids || bsLineIdsCheck.ids.length === 0
                  ? methodsCheck.bsCents
                  : undefined,
            }
          : {
              mode: "BY_AMOUNT",
              cashUsdCents: methodsCheck.cashUsdCents,
              bsCents: methodsCheck.bsCents,
              selectedCashLineIds: selectedCashCheck.ids,
            };

      const calc = calculatePaymentAllocation({
        lines: note.items.map((item) => ({
          id: item.id,
          lineOrder: item.lineOrder,
          description: item.descriptionSnapshot,
          totalRefCents: parseCents(item.totalRef.toString()),
          totalDivisasCents: parseCents(item.totalDivisas.toString()),
          pendingRefCents: parseCents(item.pendingRefBalance.toString()),
        })),
        bcvRate: rateScaled,
        input: calcInput,
      });

      if (!calc.ok) {
        throw new Error(`CALC_ERROR:${calc.error}`);
      }

      if (payload.mode === "BY_PRODUCTS") {
        if (methodsCheck.cashUsdCents !== calc.totalCashUsdCents) {
          throw new Error(
            `CALC_ERROR:El monto en efectivo $ (${centsToDecimalString(methodsCheck.cashUsdCents)}) debe coincidir con el total de las líneas marcadas en divisas ($${centsToDecimalString(calc.totalCashUsdCents)}).`
          );
        }
        if (
          payload.bsLineIds &&
          payload.bsLineIds.length > 0 &&
          methodsCheck.bsCents !== calc.totalBsCents
        ) {
          throw new Error(
            `CALC_ERROR:El monto en Bs. (${centsToDecimalString(methodsCheck.bsCents)}) debe coincidir con las líneas marcadas en Bs. (${centsToDecimalString(calc.totalBsCents)} Bs.).`
          );
        }
      }

      const payment = await tx.payment.create({
        data: {
          deliveryNoteId: note.id,
          mode: payload.mode,
          bcvRateSnapshot: activeRate.rate.value,
          bcvRateDateSnapshot: activeRate.rate.effectiveDate,
          totalCashUsd: centsToDecimalString(calc.totalCashUsdCents),
          totalBs: centsToDecimalString(calc.totalBsCents),
          totalRefCanceled: centsToDecimalString(calc.totalRefCanceledCents),
          createdById: actor.id,
          creatorNameSnapshot: actor.name,
          methods: {
            create: methodsCheck.methods.map((m) => ({
              method: m.method,
              amount: centsToDecimalString(m.amountCents),
              reference: m.reference,
            })),
          },
          allocations: {
            create: calc.lineApplications.map((app) => ({
              deliveryNoteItemId: app.deliveryNoteItemId,
              cashUsdApplied: centsToDecimalString(app.cashUsdAppliedCents),
              refCanceledByCash: centsToDecimalString(app.refCanceledByCashCents),
              refCanceledByBs: centsToDecimalString(app.refCanceledByBsCents),
              totalRefCanceled: centsToDecimalString(app.totalRefCanceledCents),
            })),
          },
        },
        select: { id: true },
      });

      await Promise.all(
        calc.lineApplications.map((app) =>
          tx.deliveryNoteItem.update({
            where: { id: app.deliveryNoteItemId },
            data: {
              pendingRefBalance: centsToDecimalString(app.newPendingRefCents),
            },
          })
        )
      );

      const nextStatus: "PENDING" | "PAID" =
        calc.newNotePendingRefCents === 0n ? "PAID" : "PENDING";

      await tx.deliveryNote.update({
        where: { id: note.id },
        data: {
          pendingRefBalance: centsToDecimalString(calc.newNotePendingRefCents),
          status: nextStatus,
        },
      });

      return {
        paymentId: payment.id,
        newPendingRefBalance: centsToDecimalString(calc.newNotePendingRefCents),
        status: nextStatus,
      };
    });

    return { ok: true, data: result };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "NOTE_NOT_FOUND") {
      return { ok: false, error: "La nota de entrega no existe.", status: 404 };
    }
    if (msg === "NOTE_VOIDED") {
      return {
        ok: false,
        error: "No se pueden registrar pagos sobre una nota de entrega anulada.",
        status: 409,
      };
    }
    if (msg === "NOTE_ALREADY_PAID") {
      return {
        ok: false,
        error: "Esta nota de entrega ya se encuentra totalmente pagada.",
        status: 409,
      };
    }
    if (msg.startsWith("CALC_ERROR:")) {
      return { ok: false, error: msg.slice("CALC_ERROR:".length), status: 400 };
    }
    throw err;
  }
}

// Lista el historial de pagos de una nota de entrega (7.8)
export async function listPaymentsForDeliveryNote(
  noteId: string
): Promise<PaymentHistoryItem[]> {
  const rows = await prisma.payment.findMany({
    where: { deliveryNoteId: noteId },
    orderBy: { paidAt: "desc" },
    include: { methods: true },
  });

  return rows.map((row) => ({
    id: row.id,
    mode: row.mode,
    bcvRate: Number(row.bcvRateSnapshot),
    bcvRateDate: row.bcvRateDateSnapshot,
    totalCashUsd: Number(row.totalCashUsd),
    totalBs: Number(row.totalBs),
    totalRefCanceled: Number(row.totalRefCanceled),
    paidAt: row.paidAt.toISOString(),
    creatorName: row.creatorNameSnapshot,
    methods: row.methods.map((m) => ({
      id: m.id,
      method: m.method,
      amount: Number(m.amount),
      reference: m.reference,
    })),
  }));
}
