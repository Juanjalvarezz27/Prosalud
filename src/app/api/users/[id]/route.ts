import { NextResponse, type NextRequest } from "next/server";
import {
  isPrismaUniqueConflict,
  uniqueConflictResponse,
  withApiErrorHandling,
} from "@/src/lib/api/http";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { hashPassword } from "@/src/lib/auth/password";
import {
  validatePasswordInput,
  validateUserProfile,
} from "@/src/lib/users/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

// Actualiza perfil/rol, estado activo/inactivo o restablece contraseña (solo ADMIN)
export async function PATCH(request: NextRequest, context: RouteContext) {
  return withApiErrorHandling("users/[id] PATCH", async () => {
    const auth = await requireApiPermission("users:manage");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await context.params;
    const targetUser = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    if (!targetUser) {
      return NextResponse.json(
        { error: "Usuario no encontrado." },
        { status: 404 }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      name?: unknown;
      email?: unknown;
      role?: unknown;
      isActive?: unknown;
      newPassword?: unknown;
    } | null;

    const action = typeof body?.action === "string" ? body.action : "profile";

    if (action === "toggle_status") {
      if (typeof body?.isActive !== "boolean") {
        return NextResponse.json(
          { error: "Estado inválido." },
          { status: 400 }
        );
      }

      if (targetUser.id === auth.user.id && body.isActive === false) {
        return NextResponse.json(
          { error: "No puedes desactivar tu propia cuenta de administrador." },
          { status: 400 }
        );
      }

      const updated = await prisma.user.update({
        where: { id },
        data: {
          isActive: body.isActive as boolean,
          // Incrementa tokenVersion al desactivar para cerrar sesiones activas al instante
          ...(body.isActive === false
            ? { tokenVersion: { increment: 1 } }
            : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
        },
      });

      return NextResponse.json({ user: updated });
    }

    if (action === "reset_password") {
      const pass = validatePasswordInput(body?.newPassword, "newPassword");
      if (!pass.ok) {
        return NextResponse.json(
          { error: pass.error, field: pass.field },
          { status: 400 }
        );
      }

      await prisma.user.update({
        where: { id },
        data: {
          passwordHash: hashPassword(pass.password),
          tokenVersion: { increment: 1 },
        },
      });

      return NextResponse.json({ ok: true });
    }

    const validated = validateUserProfile(body ?? {});
    if (!validated.ok) {
      return NextResponse.json(
        { error: validated.error, field: validated.field },
        { status: 400 }
      );
    }

    if (targetUser.id === auth.user.id && validated.data.role !== "ADMIN") {
      return NextResponse.json(
        {
          error: "No puedes quitarte el rol de administrador a ti mismo.",
          field: "role",
        },
        { status: 400 }
      );
    }

    if (validated.data.email !== targetUser.email) {
      const emailTaken = await prisma.user.findUnique({
        where: { email: validated.data.email },
        select: { id: true },
      });
      if (emailTaken) {
        return NextResponse.json(
          {
            error: "Ya existe otro usuario con ese correo electrónico.",
            field: "email",
          },
          { status: 409 }
        );
      }
    }

    const rawNewPassword =
      typeof body?.newPassword === "string" ? body.newPassword : "";
    if (rawNewPassword.length > 0) {
      const pass = validatePasswordInput(rawNewPassword, "newPassword");
      if (!pass.ok) {
        return NextResponse.json(
          { error: pass.error, field: pass.field },
          { status: 400 }
        );
      }
    }

    const emailChanged = validated.data.email !== targetUser.email;
    const roleChanged = validated.data.role !== targetUser.role;
    const passwordChanged = rawNewPassword.length > 0;
    let updated;
    try {
      updated = await prisma.user.update({
        where: { id },
        data: {
          name: validated.data.name,
          email: validated.data.email,
          role: validated.data.role,
          ...(passwordChanged ? { passwordHash: hashPassword(rawNewPassword) } : {}),
          ...(emailChanged || roleChanged || passwordChanged
            ? { tokenVersion: { increment: 1 } }
            : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
        },
      });
    } catch (err) {
      if (isPrismaUniqueConflict(err)) {
        return uniqueConflictResponse(
          "Ya existe otro usuario con ese correo electrónico.",
          "email"
        );
      }
      throw err;
    }

    return NextResponse.json({ user: updated });
  });
}
