import { NextResponse } from "next/server";
import { requireApiUser } from "@/src/lib/auth/current-user";
import { buildBcvIndicatorData } from "@/src/lib/bcv/labels";
import { ensureFreshBcvRate, getActiveBcvRate, syncAutomaticBcvRate } from "@/src/lib/bcv/service";

// Consulta el estado vigente de la tasa BCV para el indicador global (2.6)
export async function GET() {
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
}

// Fuerza un intento de sincronización automática bajo demanda (2.6)
export async function POST() {
  const auth = await requireApiUser();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const now = new Date();
  let syncError: string | null = null;
  let fallbackUsed = false;

  try {
    const res = await syncAutomaticBcvRate(now);
    fallbackUsed = res.fallbackUsed;
  } catch (err) {
    syncError = err instanceof Error ? err.message : String(err);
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
}
