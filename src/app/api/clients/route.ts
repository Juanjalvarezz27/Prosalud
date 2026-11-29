import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { recordAudit } from "@/src/lib/audit/logger";
import { listClientsPaginated } from "@/src/lib/clients/queries";
import { validateClientInput } from "@/src/lib/clients/validation";

// Listado paginado real en servidor de clientes (4.2)
export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("clients:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const result = await listClientsPaginated(request.nextUrl.searchParams);
  return NextResponse.json(result);
}

// Creación de cliente para admin y trabajador según R12 / S7 (4.3)
export async function POST(request: NextRequest) {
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

  const created = await prisma.$transaction(async (tx) => {
    const client = await tx.client.create({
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

    await recordAudit({
      actor: {
        id: auth.user.id,
        name: auth.user.name,
      },
      action: "CLIENT_CREATED",
      entity: "Client",
      entityId: client.id,
      detail: `Cliente creado: ${client.name} (${client.rif})`,
      metadata: {
        rif: client.rif,
        phone: client.phone,
      },
      tx,
    });

    return client;
  });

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
}
