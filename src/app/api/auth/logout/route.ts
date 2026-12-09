import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/src/lib/auth/cookies";
import { getCurrentUser } from "@/src/lib/auth/current-user";
import { prisma } from "@/src/lib/prisma";

// Cierra sesión limpiando cookie e invalidando tokens previos en servidor
export async function POST() {
  let revocationFailed = false;

  try {
    const user = await getCurrentUser();
    if (user) {
      await prisma.user.update({
        where: { id: user.id },
        data: { tokenVersion: { increment: 1 } },
      });
    }
  } catch (err) {
    revocationFailed = true;
    console.error("[api/auth/logout] Error revocando tokenVersion:", err);
  } finally {
    await clearSessionCookie();
  }

  if (revocationFailed) {
    return NextResponse.json(
      { ok: false, error: "La cookie local se limpió, pero falló la revocación en servidor." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
