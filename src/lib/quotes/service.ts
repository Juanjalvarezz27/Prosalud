import type { DiscountType } from "../../generated/prisma/client.js";
import { getActiveBcvRate } from "../bcv/service.ts";
import { centsToDecimalString } from "../money.ts";
import { prisma } from "../prisma.ts";
import { purgeExpiredQuotes } from "./queries.ts";
import { getNextQuoteSequence } from "./sequence.ts";
import { calculateQuoteTotals } from "./totals.ts";
import {
  canAddProductToQuote,
  MAX_QUOTE_LINES,
  validateLineQuantity,
  type QuoteDiscountInput,
} from "./validation.ts";

export interface QuoteMutationLineInput {
  productId: string;
  quantity: number;
  discount?: QuoteDiscountInput | null;
}

export const DEFAULT_QUICK_CLIENT_NAME = "Presupuesto rápido";

export interface QuoteMutationPayload {
  clientId?: string | null;
  quickClientName?: string | null;
  lines: QuoteMutationLineInput[];
  globalDiscount?: QuoteDiscountInput | null;
}

export interface QuoteActor {
  id: string;
  name: string;
}

type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

function normalizeDiscountInput(
  raw?: { type?: unknown; value?: unknown } | null
): QuoteDiscountInput | null {
  if (!raw) return null;
  const val =
    typeof raw.value === "number"
      ? String(raw.value)
      : typeof raw.value === "string"
        ? raw.value.trim()
        : "";
  if (!val) return null;
  const type: DiscountType =
    raw.type === "FIXED_AMOUNT" ? "FIXED_AMOUNT" : "PERCENTAGE";
  return { type, value: val };
}

export async function prepareValidatedQuote(
  payload: QuoteMutationPayload
): Promise<
  ServiceResult<{
    client: {
      id: string | null;
      name: string;
      rif: string | null;
      address: string | null;
      phone: string | null;
    };
    bcvRateValue: string;
    bcvRateDate: string;
    preparedItems: Array<{
      lineOrder: number;
      productId: string;
      descriptionSnapshot: string;
      quantity: number;
      priceDivisasSnapshot: string;
      priceRefSnapshot: string;
      priceRefForaneoSnapshot: string | null;
      discountType: DiscountType | null;
      discountValue: string | null;
      discountLineRef: string;
      totalRef: string;
      totalDivisas: string;
      totalRefForaneo: string | null;
    }>;
    globalDiscount: QuoteDiscountInput | null;
    totals: ReturnType<typeof calculateQuoteTotals>;
  }>
> {
  const clientId = typeof payload.clientId === "string" ? payload.clientId.trim() : "";
  const quickClientName =
    typeof payload.quickClientName === "string"
      ? payload.quickClientName.trim()
      : "";

  if (!Array.isArray(payload.lines) || payload.lines.length === 0) {
    return {
      ok: false,
      error: "La cotización debe tener al menos 1 producto.",
      status: 400,
    };
  }

  if (payload.lines.length > MAX_QUOTE_LINES) {
    return {
      ok: false,
      error: `La cotización no puede superar ${MAX_QUOTE_LINES} líneas.`,
      status: 400,
    };
  }

  for (const rawLine of payload.lines) {
    if (
      !rawLine ||
      typeof rawLine !== "object" ||
      Array.isArray(rawLine) ||
      typeof rawLine.productId !== "string" ||
      rawLine.productId.trim() === ""
    ) {
      return {
        ok: false,
        error: "Cada línea debe indicar un producto válido.",
        status: 400,
      };
    }
  }

  let resolvedClient: {
    id: string | null;
    name: string;
    rif: string | null;
    address: string | null;
    phone: string | null;
  };

  if (clientId) {
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: {
        id: true,
        name: true,
        rif: true,
        address: true,
        phone: true,
        isActive: true,
      },
    });

    if (!client || !client.isActive) {
      return {
        ok: false,
        error: "El cliente seleccionado no existe o está inactivo.",
        status: 400,
      };
    }

    resolvedClient = {
      id: client.id,
      name: client.name,
      rif: client.rif,
      address: client.address,
      phone: client.phone,
    };
  } else {
    if (quickClientName && (quickClientName.length < 2 || quickClientName.length > 150)) {
      return {
        ok: false,
        error: "El nombre o referencia rápida debe tener entre 2 y 150 caracteres.",
        status: 400,
      };
    }

    resolvedClient = {
      id: null,
      name: quickClientName || DEFAULT_QUICK_CLIENT_NAME,
      rif: null,
      address: null,
      phone: null,
    };
  }

  const activeRate = await getActiveBcvRate();
  if (!activeRate) {
    return {
      ok: false,
      error: "No existe una tasa BCV registrada para calcular el monto en Bs.",
      status: 400,
    };
  }

  const productIds = Array.from(
    new Set(payload.lines.map((line) => line.productId))
  );
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      description: true,
      priceDivisas: true,
      priceReferencial: true,
      priceReferencialForaneo: true,
      priceStatus: true,
      isActive: true,
    },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  const calcInputs: Array<{
    productId: string;
    description: string;
    quantity: number;
    priceDivisas: string;
    priceReferencial: string;
    priceReferencialForaneo: string | null;
    discount: QuoteDiscountInput | null;
  }> = [];

  for (const rawLine of payload.lines) {
    const product = productMap.get(rawLine.productId);
    if (!product) {
      return {
        ok: false,
        error: "Uno de los productos seleccionados ya no existe.",
        status: 400,
      };
    }

    const priceCheck = canAddProductToQuote({
      id: product.id,
      description: product.description,
      priceDivisas: product.priceDivisas ? product.priceDivisas.toString() : null,
      priceReferencial: product.priceReferencial
        ? product.priceReferencial.toString()
        : null,
      priceStatus: product.priceStatus,
      isActive: product.isActive,
    });
    if (!priceCheck.ok) {
      return { ok: false, error: priceCheck.error, status: 400 };
    }

    const qtyCheck = validateLineQuantity(rawLine.quantity);
    if (!qtyCheck.ok) {
      return { ok: false, error: qtyCheck.error, status: 400 };
    }

    calcInputs.push({
      productId: product.id,
      description: product.description,
      quantity: qtyCheck.quantity,
      priceDivisas: product.priceDivisas!.toString(),
      priceReferencial: product.priceReferencial!.toString(),
      priceReferencialForaneo: product.priceReferencialForaneo
        ? product.priceReferencialForaneo.toString()
        : null,
      discount: normalizeDiscountInput(rawLine.discount),
    });
  }

  const globalDiscount = normalizeDiscountInput(payload.globalDiscount);
  const totals = calculateQuoteTotals(
    calcInputs,
    activeRate.rate.value,
    globalDiscount
  );

  if (!totals.isValidTotal) {
    return {
      ok: false,
      error:
        totals.discountError ??
        "Los descuentos aplicados no son válidos para la cotización.",
      status: 400,
    };
  }

  const preparedItems = calcInputs.map((input, idx) => {
    const calcLine = totals.lines[idx];
    return {
      lineOrder: idx,
      productId: input.productId,
      descriptionSnapshot: input.description,
      quantity: input.quantity,
      priceDivisasSnapshot: input.priceDivisas,
      priceRefSnapshot: input.priceReferencial,
      priceRefForaneoSnapshot: input.priceReferencialForaneo,
      discountType: input.discount?.type ?? null,
      discountValue: input.discount ? String(input.discount.value).replace(",", ".") : null,
      discountLineRef: centsToDecimalString(calcLine.discountRefCents),
      totalRef: centsToDecimalString(calcLine.totalRefCents),
      totalDivisas: centsToDecimalString(calcLine.totalDivisasCents),
      totalRefForaneo:
        calcLine.totalForaneoCents !== null
          ? centsToDecimalString(calcLine.totalForaneoCents)
          : null,
    };
  });

  return {
    ok: true,
    data: {
      client: resolvedClient,
      bcvRateValue: activeRate.rate.value,
      bcvRateDate: activeRate.rate.effectiveDate,
      preparedItems,
      globalDiscount,
      totals,
    },
  };
}

// Crea una nueva cotización con secuencia segura y snapshots inmutables (5.1 / 5.7 / R2 / R3)
export async function createQuote(
  payload: QuoteMutationPayload,
  actor: QuoteActor
): Promise<ServiceResult<{ id: string; quoteNumber: string }>> {
  await purgeExpiredQuotes();

  const prepared = await prepareValidatedQuote(payload);
  if (!prepared.ok) return prepared;

  const { client, bcvRateValue, bcvRateDate, preparedItems, globalDiscount, totals } =
    prepared.data;

  const created = await prisma.$transaction(async (tx) => {
    const seq = await getNextQuoteSequence(tx);

    const quote = await tx.quote.create({
      data: {
        sequenceNumber: seq.sequenceNumber,
        quoteNumber: seq.quoteNumber,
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
        createdById: actor.id,
        creatorNameSnapshot: actor.name,
        items: {
          create: preparedItems,
        },
      },
      select: { id: true, quoteNumber: true },
    });

    return quote;
  });

  return { ok: true, data: created };
}

// Edita una cotización existente mientras no haya sido convertida ni haya expirado (5.7 / R3)
export async function updateQuote(
  quoteId: string,
  payload: QuoteMutationPayload
): Promise<ServiceResult<{ id: string; quoteNumber: string }>> {
  await purgeExpiredQuotes();

  const existing = await prisma.quote.findUnique({
    where: { id: quoteId },
    select: { id: true, quoteNumber: true, convertedAt: true },
  });

  if (!existing) {
    return {
      ok: false,
      error: "La cotización no existe o venció su vigencia de 7 días.",
      status: 404,
    };
  }

  if (existing.convertedAt) {
    return {
      ok: false,
      error: "Las cotizaciones convertidas en nota de entrega son de solo lectura.",
      status: 409,
    };
  }

  const prepared = await prepareValidatedQuote(payload);
  if (!prepared.ok) return prepared;

  const { client, bcvRateValue, bcvRateDate, preparedItems, globalDiscount, totals } =
    prepared.data;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      // Lock exclusivo para evitar sobrescribir una cotización recién convertida o eliminada
      const locked = await tx.$queryRaw<
        Array<{ id: string; convertedAt: Date | null }>
      >`SELECT "id", "convertedAt" FROM "Quote" WHERE "id" = ${quoteId} FOR UPDATE`;

      if (locked.length === 0) {
        throw new Error("QUOTE_NOT_FOUND");
      }
      if (locked[0].convertedAt) {
        throw new Error("QUOTE_CONVERTED");
      }

      await tx.quoteItem.deleteMany({ where: { quoteId } });

      const quote = await tx.quote.update({
        where: { id: quoteId },
        data: {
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
          items: {
            create: preparedItems,
          },
        },
        select: { id: true, quoteNumber: true },
      });

      return quote;
    });

    return { ok: true, data: updated };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "QUOTE_NOT_FOUND") {
      return {
        ok: false,
        error: "La cotización no existe o venció su vigencia de 7 días.",
        status: 404,
      };
    }
    if (msg === "QUOTE_CONVERTED") {
      return {
        ok: false,
        error: "Las cotizaciones convertidas en nota de entrega son de solo lectura.",
        status: 409,
      };
    }
    throw err;
  }
}
