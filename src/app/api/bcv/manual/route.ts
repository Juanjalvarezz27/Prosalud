import { NextResponse, type NextRequest } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { buildBcvIndicatorData } from "@/src/lib/bcv/labels";
import { getActiveBcvRate, setManualBcvRate } from "@/src/lib/bcv/service";
import { validateManualBcvInput } from "@/src/lib/bcv/validation";

// Entrada manual de tasa BCV (solo ADMIN según R12, con confirmación > 35% según R18)
export async function POST(request: NextRequest) {
  return withApiErrorHandling("api/bcv/manual POST", async () => {
    const auth = await requireApiPermission("bcv:set_manual");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    const validated = validateManualBcvInput(body ?? {});
    if (!validated.ok) {
      return NextResponse.json(
        { error: validated.error, field: validated.field },
        { status: 400 }
      );
    }

    const result = await setManualBcvRate({
      value: validated.data.value,
      effectiveDate: validated.data.effectiveDate,
      confirmLargeVariation: validated.data.confirmLargeVariation,
      actor: { id: auth.user.id },
    });

    if (result.status === "confirmation_required") {
      return NextResponse.json(
        {
          requiresConfirmation: true,
          variation: result.variation,
          error: `La tasa ingresada varía ${result.variation.variationPercent}% respecto a la anterior (supera el 35%). Confirma para aplicarla.`,
        },
        { status: 409 }
      );
    }

    const now = new Date();
    const active = await getActiveBcvRate(now);

    return NextResponse.json(
      {
        rate: result.rate,
        indicator: buildBcvIndicatorData(active, now),
      },
      { status: 201 }
    );
  });
}
