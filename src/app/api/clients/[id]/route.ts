import { NextResponse, type NextRequest } from "next/server";
import {
  isPrismaUniqueConflict,
  uniqueConflictResponse,
  withApiErrorHandling,
} from "@/src/lib/api/http";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { getClientById } from "@/src/lib/clients/queries";
import { validateClientInput } from "@/src/lib/clients/validation";
import { getClientAccountSummary } from "@/src/lib/payments/queries";

interface RouteContext {
  params: Promise<{ id: string }>;
}

// Consulta ficha de cliente (4.5)
export async function GET(_request: NextRequest, context: RouteContext) {
  return withApiErrorHandling("clients/[id] GET", async () => {
    const auth = await requireApiPermission("clients:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await context.params;
    const client = await getClientById(id);
    if (!client) {
      return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
    }

    const accountSummary = await getClientAccountSummary(id);

    return NextResponse.json({ client, accountSummary });
  });
}

// Edición de clientes (solo ADMIN según R12 / S7 - 4.4)
export async function PATCH(request: NextRequest, context: RouteContext) {
  return withApiErrorHandling("clients/[id] PATCH", async () => {
    const auth = await requireApiPermission("clients:manage");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const { id } = await context.params;
    const existing = await prisma.client.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        rif: true,
        isActive: true,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
    }

    const body = (await request.json().catch(() => null)) as {
      name?: unknown;
      rif?: unknown;
      address?: unknown;
      phone?: unknown;
    } | null;

    const validated = validateClientInput({
      name: body?.name,
      rif: body?.rif,
      address: body?.address,
      phone: body?.phone,
    });

    if (!validated.ok) {
      return NextResponse.json(
        { error: validated.error, field: validated.field },
        { status: 400 }
      );
    }

    const duplicate = await prisma.client.findFirst({
      where: {
        normalizedRif: validated.data.normalizedRif,
        id: { not: id },
      },
      select: { id: true, name: true, rif: true },
    });

    if (duplicate) {
      return NextResponse.json(
        {
          error: `Ya existe otro cliente con el RIF ${duplicate.rif} ("${duplicate.name}").`,
          field: "rif",
        },
        { status: 409 }
      );
    }

    let updated;
    try {
      updated = await prisma.client.update({
        where: { id },
        data: {
          name: validated.data.name,
          rif: validated.data.rif,
          normalizedRif: validated.data.normalizedRif,
          address: validated.data.address,
          phone: validated.data.phone,
        },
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
    } catch (err) {
      if (isPrismaUniqueConflict(err)) {
        return uniqueConflictResponse(
          `Ya existe otro cliente con el RIF ${validated.data.rif}.`,
          "rif"
        );
      }
      throw err;
    }

    return NextResponse.json({
      client: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  });
}
