import { NextResponse } from "next/server";
import { withApiErrorHandling } from "@/src/lib/api/http";
import { requireApiUser } from "@/src/lib/auth/current-user";
import { buildBcvIndicatorData } from "@/src/lib/bcv/labels";
import { ensureFreshBcvRate, getActiveBcvRate, triggerManualBcvSync } from "@/src/lib/bcv/service";

// Consulta el estado vigente de la tasa BCV para el indicador global (2.6)
export async function GET() {
  return withApiErrorHandling("api/bcv/active GET", async () => {
    const auth = await requireApiUser();
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const now = new Date();
    const { active, syncError } = await ensureFreshBcvRate(now);

    return NextResponse.json({
      indicator: buildBcvIndicatorData(active, now),
      syncError,
    });
  });
}

// Fuerza un intento de sincronización automática bajo demanda con coalesce/cooldown (2.6)
export async function POST() {
  return withApiErrorHandling("api/bcv/active POST", async () => {
    const auth = await requireApiUser();
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const now = new Date();
    let syncError: string | null = null;
    let fallbackUsed = false;

    try {
      const res = await triggerManualBcvSync(now);
      fallbackUsed = res.fallbackUsed;
    } catch (err) {
      console.error("[api/bcv/active] Error en POST:", err);
      syncError =
        err instanceof Error && err.message.startsWith("Tasa automática rechazada:")
          ? err.message
          : "No se pudo sincronizar la tasa BCV en este momento.";
    }

    const active = await getActiveBcvRate(now);

    return NextResponse.json(
      {
        indicator: buildBcvIndicatorData(active, now),
        fallbackUsed,
        syncError,
      },
      { status: syncError && !active ? 502 : 200 }
    );
  });
}
