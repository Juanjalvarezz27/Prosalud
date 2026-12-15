import { prisma } from "@/src/lib/prisma";
import type { ClientListItem } from "@/src/lib/clients/queries";
import type { QuoteDraftDiscount, QuoteDraftLine } from "@/src/components/quotes/quote-builder";
import { canAddProductToQuote } from "./validation";
import { getQuoteDetail, type QuoteDetail } from "./queries";
import { DEFAULT_QUICK_CLIENT_NAME } from "./service";

export interface QuoteBuilderPrefill {
  sourceQuote: QuoteDetail;
  initialClient: ClientListItem | null;
  initialQuickClientName: string;
  initialLines: QuoteDraftLine[];
  initialGlobalDiscount: QuoteDraftDiscount | null;
  warning: string | null;
}

// Prepara cliente activo, líneas con precios vigentes del catálogo y descuentos para editar o duplicar (5.7)
export async function getQuotePrefillForBuilder(
  quoteId: string
): Promise<QuoteBuilderPrefill | null> {
  const sourceQuote = await getQuoteDetail(quoteId);
  if (!sourceQuote) return null;

  let initialClient: ClientListItem | null = null;
  if (sourceQuote.clientId) {
    const client = await prisma.client.findUnique({
      where: { id: sourceQuote.clientId },
      select: {
        id: true,
        name: true,
        rif: true,
        address: true,
        phone: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (client && client.isActive) {
      initialClient = {
        ...client,
        createdAt: client.createdAt.toISOString(),
        updatedAt: client.updatedAt.toISOString(),
      };
    }
  }

  const productIds = Array.from(
    new Set(
      sourceQuote.items
        .map((item) => item.productId)
        .filter((id): id is string => Boolean(id))
    )
  );

  const products =
    productIds.length > 0
      ? await prisma.product.findMany({
          where: { id: { in: productIds } },
          select: {
            id: true,
            description: true,
            priceDivisas: true,
            priceReferencial: true,
            priceReferencialForaneo: true,
            priceStatus: true,
            isActive: true,
            category: { select: { name: true } },
          },
        })
      : [];

  const productMap = new Map(products.map((p) => [p.id, p]));
  const initialLines: QuoteDraftLine[] = [];
  let omittedCount = 0;
  let priceChangedCount = 0;

  for (const item of sourceQuote.items) {
    if (!item.productId) {
      omittedCount += 1;
      continue;
    }

    const product = productMap.get(item.productId);
    if (!product) {
      omittedCount += 1;
      continue;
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
      omittedCount += 1;
      continue;
    }

    const currentDiv = Number(product.priceDivisas!).toFixed(2);
    const currentRef = Number(product.priceReferencial!).toFixed(2);
    const currentForaneo = product.priceReferencialForaneo
      ? Number(product.priceReferencialForaneo).toFixed(2)
      : null;
    if (
      currentDiv !== item.priceDivisas ||
      currentRef !== item.priceReferencial ||
      currentForaneo !== item.priceReferencialForaneo
    ) {
      priceChangedCount += 1;
    }

    initialLines.push({
      productId: product.id,
      description: product.description,
      categoryName: product.category.name,
      priceDivisas: product.priceDivisas!.toString(),
      priceReferencial: product.priceReferencial!.toString(),
      priceReferencialForaneo: product.priceReferencialForaneo
        ? product.priceReferencialForaneo.toString()
        : null,
      quantity: item.quantity,
      discount:
        item.discountType && item.discountValue
          ? { type: item.discountType, value: item.discountValue }
          : null,
    });
  }

  const initialGlobalDiscount: QuoteDraftDiscount | null =
    sourceQuote.discountType && sourceQuote.discountValue
      ? { type: sourceQuote.discountType, value: sourceQuote.discountValue }
      : null;

  const warnings: string[] = [];
  if (omittedCount > 0) {
    warnings.push(
      `${omittedCount} ${omittedCount === 1 ? "producto fue omitido" : "productos fueron omitidos"} porque está inactivo o no tiene ambos precios completos.`
    );
  }
  if (priceChangedCount > 0) {
    warnings.push(
      `${priceChangedCount} ${priceChangedCount === 1 ? "producto cambió" : "productos cambiaron"} de precio en el catálogo desde que se emitió esta cotización; al guardar se aplicarán los precios vigentes.`
    );
  }
  const warning = warnings.length > 0 ? warnings.join(" ") : null;

  const initialQuickClientName =
    !initialClient && sourceQuote.clientName !== DEFAULT_QUICK_CLIENT_NAME
      ? sourceQuote.clientName
      : "";

  return {
    sourceQuote,
    initialClient,
    initialQuickClientName,
    initialLines,
    initialGlobalDiscount,
    warning,
  };
}
