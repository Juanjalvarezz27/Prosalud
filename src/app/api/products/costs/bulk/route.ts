import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  calculatePricesFromCost,
  parseOptionalPercent,
  validateCostStructureInput,
} from "@/src/lib/catalog/cost-structure";
import { computePriceStatus } from "@/src/lib/catalog/normalize";
import { parseOptionalProductPrice } from "@/src/lib/catalog/validation";
import { prisma } from "@/src/lib/prisma";

const MAX_BULK_ROWS = 200;

interface BulkRowPayload {
  id?: unknown;
  costUsd?: unknown;
  marginDivisasPct?: unknown;
  refGapPct?: unknown;
  foraneoGapPct?: unknown;
  priceDivisas?: unknown;
  priceReferencial?: unknown;
  priceReferencialForaneo?: unknown;
}

// Guarda ediciones en lote de estructura de costos o aplica porcentajes masivos (solo ADMIN)
export async function POST(request: NextRequest) {
  return withApiErrorHandling("products/costs/bulk POST", async () => {
    const auth = await requireApiPermission("products:manage");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const body = (await request.json().catch(() => null)) as {
      mode?: unknown;
      items?: unknown;
      productIds?: unknown;
      categoryId?: unknown;
      applyToAllActive?: unknown;
      marginDivisasPct?: unknown;
      refGapPct?: unknown;
      foraneoGapPct?: unknown;
      clearForaneo?: unknown;
    } | null;

    const mode = body?.mode;

    if (mode === "ROWS") {
      if (!Array.isArray(body?.items) || body.items.length === 0) {
        return NextResponse.json(
          { error: "No hay productos modificados para guardar." },
          { status: 400 }
        );
      }
      if (body.items.length > MAX_BULK_ROWS) {
        return NextResponse.json(
          { error: `Solo puedes guardar hasta ${MAX_BULK_ROWS} productos a la vez.` },
          { status: 400 }
        );
      }

      const validatedRows: Array<{
        id: string;
        costUsd: string | null;
        marginDivisasPct: string | null;
        refGapPct: string | null;
        foraneoGapPct: string | null;
        priceDivisas: string | null;
        priceReferencial: string | null;
        priceReferencialForaneo: string | null;
        priceStatus: ReturnType<typeof computePriceStatus>;
      }> = [];

      for (const raw of body.items as BulkRowPayload[]) {
        const id = typeof raw?.id === "string" ? raw.id.trim() : "";
        if (!id) {
          return NextResponse.json(
            { error: "Identificador de producto inválido." },
            { status: 400 }
          );
        }

        const costCheck = validateCostStructureInput({
          costUsd: raw.costUsd,
          marginDivisasPct: raw.marginDivisasPct,
          refGapPct: raw.refGapPct,
          foraneoGapPct: raw.foraneoGapPct,
        });
        if (!costCheck.ok) {
          return NextResponse.json({ error: costCheck.error }, { status: 400 });
        }

        const divCheck = parseOptionalProductPrice(raw.priceDivisas, "PVP Divisas");
        if (!divCheck.ok) {
          return NextResponse.json({ error: divCheck.error }, { status: 400 });
        }
        const refCheck = parseOptionalProductPrice(
          raw.priceReferencial,
          "PVP Referencial"
        );
        if (!refCheck.ok) {
          return NextResponse.json({ error: refCheck.error }, { status: 400 });
        }
        const forCheck = parseOptionalProductPrice(
          raw.priceReferencialForaneo,
          "PVP Ref. Foráneo"
        );
        if (!forCheck.ok) {
          return NextResponse.json({ error: forCheck.error }, { status: 400 });
        }

        validatedRows.push({
          id,
          ...costCheck.data,
          priceDivisas: divCheck.data,
          priceReferencial: refCheck.data,
          priceReferencialForaneo: forCheck.data,
          priceStatus: computePriceStatus(divCheck.data, refCheck.data),
        });
      }

      await prisma.$transaction(
        validatedRows.map((row) =>
          prisma.product.update({
            where: { id: row.id },
            data: {
              costUsd: row.costUsd,
              marginDivisasPct: row.marginDivisasPct,
              refGapPct: row.refGapPct,
              foraneoGapPct: row.foraneoGapPct,
              priceDivisas: row.priceDivisas,
              priceReferencial: row.priceReferencial,
              priceReferencialForaneo: row.priceReferencialForaneo,
              priceStatus: row.priceStatus,
            },
          })
        )
      );

      return NextResponse.json({
        updatedCount: validatedRows.length,
      });
    }

    if (mode === "APPLY_PERCENT") {
      const hasMargin =
        body?.marginDivisasPct !== undefined &&
        String(body.marginDivisasPct ?? "").trim() !== "";
      const hasRefGap =
        body?.refGapPct !== undefined && String(body.refGapPct ?? "").trim() !== "";
      const hasForaneoGap =
        body?.foraneoGapPct !== undefined &&
        String(body.foraneoGapPct ?? "").trim() !== "";
      const clearForaneo = body?.clearForaneo === true;

      if (!hasMargin && !hasRefGap && !hasForaneoGap && !clearForaneo) {
        return NextResponse.json(
          { error: "Indica al menos un porcentaje para aplicar masivamente." },
          { status: 400 }
        );
      }

      const marginRes = hasMargin
        ? parseOptionalPercent(body?.marginDivisasPct, "% Ganancia")
        : { ok: true as const, data: null };
      if (!marginRes.ok) {
        return NextResponse.json({ error: marginRes.error }, { status: 400 });
      }

      const refGapRes = hasRefGap
        ? parseOptionalPercent(body?.refGapPct, "% Brecha Ref.")
        : { ok: true as const, data: null };
      if (!refGapRes.ok) {
        return NextResponse.json({ error: refGapRes.error }, { status: 400 });
      }

      const foraneoGapRes = hasForaneoGap
        ? parseOptionalPercent(body?.foraneoGapPct, "% Brecha Foráneo")
        : { ok: true as const, data: null };
      if (!foraneoGapRes.ok) {
        return NextResponse.json({ error: foraneoGapRes.error }, { status: 400 });
      }

      const where: {
        isActive: boolean;
        id?: { in: string[] };
        categoryId?: string;
      } = { isActive: true };

      if (Array.isArray(body?.productIds) && body.productIds.length > 0) {
        const ids = body.productIds
          .filter((id): id is string => typeof id === "string" && id.trim() !== "")
          .map((id) => id.trim());
        if (ids.length === 0) {
          return NextResponse.json(
            { error: "Selecciona al menos un producto." },
            { status: 400 }
          );
        }
        where.id = { in: ids };
      } else if (typeof body?.categoryId === "string" && body.categoryId.trim()) {
        where.categoryId = body.categoryId.trim();
      } else if (body?.applyToAllActive !== true) {
        return NextResponse.json(
          { error: "Selecciona productos, una categoría o todo el catálogo activo." },
          { status: 400 }
        );
      }

      const targets = await prisma.product.findMany({
        where,
        select: {
          id: true,
          costUsd: true,
          marginDivisasPct: true,
          refGapPct: true,
          foraneoGapPct: true,
          priceDivisas: true,
          priceReferencial: true,
          priceReferencialForaneo: true,
        },
      });

      const updates: Array<ReturnType<typeof prisma.product.update>> = [];
      let skippedWithoutCost = 0;

      for (const product of targets) {
        const costStr = product.costUsd ? product.costUsd.toFixed(2) : null;
        if (!costStr) {
          skippedWithoutCost += 1;
          continue;
        }

        const nextMargin = hasMargin
          ? marginRes.data
          : product.marginDivisasPct
            ? product.marginDivisasPct.toFixed(2)
            : null;
        const nextRefGap = hasRefGap
          ? refGapRes.data
          : product.refGapPct
            ? product.refGapPct.toFixed(2)
            : null;
        const nextForaneoGap = clearForaneo
          ? null
          : hasForaneoGap
            ? foraneoGapRes.data
            : product.foraneoGapPct
              ? product.foraneoGapPct.toFixed(2)
              : null;

        const calculated = calculatePricesFromCost({
          costUsd: costStr,
          marginDivisasPct: nextMargin,
          refGapPct: nextRefGap,
          foraneoGapPct: nextForaneoGap,
        });

        const nextDivisas =
          calculated.priceDivisas ??
          (product.priceDivisas ? product.priceDivisas.toFixed(2) : null);
        const nextRef =
          calculated.priceReferencial ??
          (product.priceReferencial ? product.priceReferencial.toFixed(2) : null);
        const nextForaneo = clearForaneo
          ? null
          : calculated.priceReferencialForaneo ??
            (product.priceReferencialForaneo
              ? product.priceReferencialForaneo.toFixed(2)
              : null);

        updates.push(
          prisma.product.update({
            where: { id: product.id },
            data: {
              marginDivisasPct: nextMargin,
              refGapPct: nextRefGap,
              foraneoGapPct: nextForaneoGap,
              priceDivisas: nextDivisas,
              priceReferencial: nextRef,
              priceReferencialForaneo: nextForaneo,
              priceStatus: computePriceStatus(nextDivisas, nextRef),
            },
          })
        );
      }

      if (updates.length > 0) {
        await prisma.$transaction(updates);
      }

      return NextResponse.json({
        updatedCount: updates.length,
        skippedWithoutCost,
      });
    }

    return NextResponse.json(
      { error: "Modo de actualización de costos inválido." },
      { status: 400 }
    );
  });
}
