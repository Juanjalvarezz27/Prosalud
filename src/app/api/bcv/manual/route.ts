import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { setManualBcvRate } from "@/src/lib/bcv/service";
import { validateManualBcvInput } from "@/src/lib/bcv/validation";

// Entrada manual de tasa BCV (solo ADMIN según R12, con confirmación > 35% según R18)
export async function POST(request: NextRequest) {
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
    actor: { id: auth.user.id, name: auth.user.name },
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

  return NextResponse.json({ rate: result.rate }, { status: 201 });
}
