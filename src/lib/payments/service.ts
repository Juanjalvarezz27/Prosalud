import { Prisma, type PaymentMethodType, type PaymentMode } from "../../generated/prisma/client.ts";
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
  type ValidatedPaymentMethodEntry,
} from "./validation.ts";

export interface RegisterPaymentPayload {
  mode: PaymentMode;
  methods: RawPaymentMethodEntry[];
  cashUsdLineIds?: string[];
  bsLineIds?: string[];
  bsForaneoLineIds?: string[];
  selectedCashLineIds?: string[];
}

export interface InitialPaymentPayload {
  mode: PaymentMode;
  methods: RawPaymentMethodEntry[];
  cashUsdLineIndexes?: number[];
  bsLineIndexes?: number[];
  bsForaneoLineIndexes?: number[];
  selectedCashLineIndexes?: number[];
}

export interface ValidatedPaymentRequest {
  mode: PaymentMode;
  methods: ValidatedPaymentMethodEntry[];
  cashUsdCents: bigint;
  bsCents: bigint;
  cashUsdLineIds?: string[];
  bsLineIds?: string[];
  bsForaneoLineIds?: string[];
  selectedCashLineIds?: string[];
}

export interface PaymentAllocationHistoryItem {
  deliveryNoteItemId: string;
  description?: string;
  cashUsdApplied: number;
  bsApplied: number;
  usedForaneo: boolean;
  refCanceledByCash: number;
  refCanceledByBs: number;
  totalRefCanceled: number;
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
  allocations?: PaymentAllocationHistoryItem[];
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

// Valida estructura de solicitud de pago y medios de pago R18 antes de abrir transacción
export function validateRegisterPaymentPayload(
  payload: RegisterPaymentPayload
): { ok: true; data: ValidatedPaymentRequest } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Cuerpo de solicitud inválido." };
  }
  if (payload.mode !== "BY_PRODUCTS" && payload.mode !== "BY_AMOUNT") {
    return { ok: false, error: "Modo de pago inválido." };
  }

  const cashLineIdsCheck = parseOptionalLineIdArray(
    payload.cashUsdLineIds,
    "de productos en divisas"
  );
  if (!cashLineIdsCheck.ok) {
    return { ok: false, error: cashLineIdsCheck.error };
  }
  const bsLineIdsCheck = parseOptionalLineIdArray(
    payload.bsLineIds,
    "de productos en Bs."
  );
  if (!bsLineIdsCheck.ok) {
    return { ok: false, error: bsLineIdsCheck.error };
  }
  const bsForaneoLineIdsCheck = parseOptionalLineIdArray(
    payload.bsForaneoLineIds,
    "de productos en Bs. Foráneo"
  );
  if (!bsForaneoLineIdsCheck.ok) {
    return { ok: false, error: bsForaneoLineIdsCheck.error };
  }
  const selectedCashCheck = parseOptionalLineIdArray(
    payload.selectedCashLineIds,
    "de selección de efectivo"
  );
  if (!selectedCashCheck.ok) {
    return { ok: false, error: selectedCashCheck.error };
  }

  const methodsCheck = validatePaymentMethods(payload.methods);
  if (!methodsCheck.ok) {
    return { ok: false, error: methodsCheck.error };
  }

  return {
    ok: true,
    data: {
      mode: payload.mode,
      methods: methodsCheck.methods,
      cashUsdCents: methodsCheck.cashUsdCents,
      bsCents: methodsCheck.bsCents,
      cashUsdLineIds: cashLineIdsCheck.ids,
      bsLineIds: bsLineIdsCheck.ids,
      bsForaneoLineIds: bsForaneoLineIdsCheck.ids,
      selectedCashLineIds: selectedCashCheck.ids,
    },
  };
}

// Convierte índices de línea en IDs reales cuando el pago se emite junto con la nota (7.6)
export function resolveInitialPaymentPayload(
  payload: InitialPaymentPayload,
  orderedItemIds: string[]
): { ok: true; data: RegisterPaymentPayload } | { ok: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "Formato de pago inicial inválido." };
  }

  const mapIndexes = (
    indexes: number[] | undefined,
    label: string
  ): { ok: true; ids: string[] | undefined } | { ok: false; error: string } => {
    if (indexes === undefined || indexes === null) {
      return { ok: true, ids: undefined };
    }
    if (!Array.isArray(indexes)) {
      return { ok: false, error: `El listado ${label} tiene un formato inválido.` };
    }
    const ids: string[] = [];
    for (const rawIdx of indexes) {
      if (
        typeof rawIdx !== "number" ||
        !Number.isInteger(rawIdx) ||
        rawIdx < 0 ||
        rawIdx >= orderedItemIds.length
      ) {
        return { ok: false, error: `Índice de línea inválido en ${label}.` };
      }
      ids.push(orderedItemIds[rawIdx]);
    }
    return { ok: true, ids };
  };

  const cashIds = mapIndexes(payload.cashUsdLineIndexes, "de productos en divisas");
  if (!cashIds.ok) return cashIds;
  const bsIds = mapIndexes(payload.bsLineIndexes, "de productos en Bs.");
  if (!bsIds.ok) return bsIds;
  const bsForaneoIds = mapIndexes(
    payload.bsForaneoLineIndexes,
    "de productos en Bs. Foráneo"
  );
  if (!bsForaneoIds.ok) return bsForaneoIds;
  const selectedCashIds = mapIndexes(
    payload.selectedCashLineIndexes,
    "de selección de efectivo"
  );
  if (!selectedCashIds.ok) return selectedCashIds;

  return {
    ok: true,
    data: {
      mode: payload.mode,
      methods: payload.methods,
      cashUsdLineIds: cashIds.ids,
      bsLineIds: bsIds.ids,
      bsForaneoLineIds: bsForaneoIds.ids,
      selectedCashLineIds: selectedCashIds.ids,
    },
  };
}

// Aplica un pago validado dentro de una transacción Prisma existente (usado en abonos y pago al emitir)
export async function applyValidatedPaymentInTx(params: {
  tx: Prisma.TransactionClient;
  noteId: string;
  validated: ValidatedPaymentRequest;
  bcvRateValue: string;
  bcvRateDate: string;
  actor: QuoteActor;
  paidAt?: Date;
}): Promise<{
  paymentId: string;
  newPendingRefBalance: string;
  status: "PENDING" | "PAID";
}> {
  const { tx, noteId, validated, bcvRateValue, bcvRateDate, actor, paidAt } = params;
  const rateScaled = parseRate(bcvRateValue);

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

  const hasSelectedBsLines =
    (validated.bsLineIds && validated.bsLineIds.length > 0) ||
    (validated.bsForaneoLineIds && validated.bsForaneoLineIds.length > 0);

  const calcInput: PaymentAllocationInput =
    validated.mode === "BY_PRODUCTS"
      ? {
          mode: "BY_PRODUCTS",
          cashUsdLineIds: validated.cashUsdLineIds ?? [],
          bsLineIds: validated.bsLineIds,
          bsForaneoLineIds: validated.bsForaneoLineIds,
          bsCents: !hasSelectedBsLines ? validated.bsCents : undefined,
        }
      : {
          mode: "BY_AMOUNT",
          cashUsdCents: validated.cashUsdCents,
          bsCents: validated.bsCents,
          selectedCashLineIds: validated.selectedCashLineIds,
        };

  const calc = calculatePaymentAllocation({
    lines: note.items.map((item) => ({
      id: item.id,
      lineOrder: item.lineOrder,
      description: item.descriptionSnapshot,
      totalRefCents: parseCents(item.totalRef.toString()),
      totalDivisasCents: parseCents(item.totalDivisas.toString()),
      totalRefForaneoCents:
        item.totalRefForaneo !== null
          ? parseCents(item.totalRefForaneo.toString())
          : null,
      pendingRefCents: parseCents(item.pendingRefBalance.toString()),
    })),
    bcvRate: rateScaled,
    input: calcInput,
  });

  if (!calc.ok) {
    throw new Error(`CALC_ERROR:${calc.error}`);
  }

  if (validated.mode === "BY_PRODUCTS") {
    if (validated.cashUsdCents !== calc.totalCashUsdCents) {
      throw new Error(
        `CALC_ERROR:El monto en efectivo $ (${centsToDecimalString(validated.cashUsdCents)}) debe coincidir con el total de las líneas marcadas en divisas ($${centsToDecimalString(calc.totalCashUsdCents)}).`
      );
    }
    if (hasSelectedBsLines && validated.bsCents !== calc.totalBsCents) {
      throw new Error(
        `CALC_ERROR:El monto en Bs. (${centsToDecimalString(validated.bsCents)}) debe coincidir con las líneas marcadas en Bs. (${centsToDecimalString(calc.totalBsCents)} Bs.).`
      );
    }
  }

  const payment = await tx.payment.create({
    data: {
      deliveryNoteId: note.id,
      mode: validated.mode,
      bcvRateSnapshot: bcvRateValue,
      bcvRateDateSnapshot: bcvRateDate,
      totalCashUsd: centsToDecimalString(calc.totalCashUsdCents),
      totalBs: centsToDecimalString(calc.totalBsCents),
      totalRefCanceled: centsToDecimalString(calc.totalRefCanceledCents),
      ...(paidAt ? { paidAt } : {}),
      createdById: actor.id,
      creatorNameSnapshot: actor.name,
      methods: {
        create: validated.methods.map((m) => ({
          method: m.method,
          amount: centsToDecimalString(m.amountCents),
          reference: m.reference,
        })),
      },
      allocations: {
        create: calc.lineApplications.map((app) => ({
          deliveryNoteItemId: app.deliveryNoteItemId,
          cashUsdApplied: centsToDecimalString(app.cashUsdAppliedCents),
          bsApplied: centsToDecimalString(app.bsAppliedCents),
          usedForaneo: app.usedForaneo,
          refCanceledByCash: centsToDecimalString(app.refCanceledByCashCents),
          refCanceledByBs: centsToDecimalString(app.refCanceledByBsCents),
          totalRefCanceled: centsToDecimalString(app.totalRefCanceledCents),
        })),
      },
    },
    select: { id: true },
  });

  if (calc.lineApplications.length > 0) {
    const valuesSql = Prisma.join(
      calc.lineApplications.map(
        (app) =>
          Prisma.sql`(${app.deliveryNoteItemId}, ${centsToDecimalString(app.newPendingRefCents)})`
      )
    );
    await tx.$executeRaw`
      UPDATE "DeliveryNoteItem" AS i
      SET "pendingRefBalance" = v.bal::numeric(14, 2)
      FROM (VALUES ${valuesSql}) AS v(id, bal)
      WHERE i."id" = v.id
    `;
  }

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
  const validatedCheck = validateRegisterPaymentPayload(payload);
  if (!validatedCheck.ok) {
    return { ok: false, error: validatedCheck.error, status: 400 };
  }

  const activeRate = await getActiveBcvRate();
  if (!activeRate) {
    return {
      ok: false,
      error: "No existe una tasa BCV registrada para procesar el pago.",
      status: 400,
    };
  }

  try {
    const result = await prisma.$transaction((tx) =>
      applyValidatedPaymentInTx({
        tx,
        noteId,
        validated: validatedCheck.data,
        bcvRateValue: activeRate.rate.value,
        bcvRateDate: activeRate.rate.effectiveDate,
        actor,
      })
    );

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
    include: {
      methods: true,
      allocations: {
        include: {
          deliveryNoteItem: { select: { descriptionSnapshot: true } },
        },
      },
    },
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
    allocations: row.allocations.map((a) => ({
      deliveryNoteItemId: a.deliveryNoteItemId,
      description: a.deliveryNoteItem.descriptionSnapshot,
      cashUsdApplied: Number(a.cashUsdApplied),
      bsApplied: Number(a.bsApplied),
      usedForaneo: a.usedForaneo,
      refCanceledByCash: Number(a.refCanceledByCash),
      refCanceledByBs: Number(a.refCanceledByBs),
      totalRefCanceled: Number(a.totalRefCanceled),
    })),
  }));
}
