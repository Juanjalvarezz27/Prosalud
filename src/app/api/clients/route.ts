import { NextResponse, type NextRequest } from "next/server";
import {
  isPrismaUniqueConflict,
  uniqueConflictResponse,
  withApiErrorHandling,
} from "@/src/lib/api/http";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { listClientsPaginated } from "@/src/lib/clients/queries";
import { validateClientInput } from "@/src/lib/clients/validation";

// Listado paginado real en servidor de clientes (4.2)
export async function GET(request: NextRequest) {
  return withApiErrorHandling("clients GET", async () => {
    const auth = await requireApiPermission("clients:read");
    if (auth.errorResponse) {
      return auth.errorResponse;
    }

    const result = await listClientsPaginated(request.nextUrl.searchParams);
    return NextResponse.json(result);
  });
}

// Creación de cliente para admin y trabajador según R12 / S7 (4.3)
export async function POST(request: NextRequest) {
  return withApiErrorHandling("clients POST", async () => {
    const auth = await requireApiPermission("clients:create");
    if (auth.errorResponse) {
      return auth.errorResponse;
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

    const existing = await prisma.client.findUnique({
      where: { normalizedRif: validated.data.normalizedRif },
      select: { id: true, name: true, rif: true },
    });

    if (existing) {
      return NextResponse.json(
        {
          error: `Ya existe un cliente registrado con el RIF ${existing.rif} ("${existing.name}").`,
          field: "rif",
        },
        { status: 409 }
      );
    }

    let created;
    try {
      created = await prisma.client.create({
        data: {
          name: validated.data.name,
          rif: validated.data.rif,
          normalizedRif: validated.data.normalizedRif,
          address: validated.data.address,
          phone: validated.data.phone,
          isActive: true,
          createdById: auth.user.id,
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
          `Ya existe un cliente registrado con el RIF ${validated.data.rif}.`,
          "rif"
        );
      }
      throw err;
    }

    return NextResponse.json(
      {
        client: {
          id: created.id,
          name: created.name,
          rif: created.rif,
          address: created.address,
          phone: created.phone,
          isActive: created.isActive,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  });
}
