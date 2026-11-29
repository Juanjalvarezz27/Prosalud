import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { hashPassword } from "@/src/lib/auth/password";
import { listUsersPaginated } from "@/src/lib/users/queries";
import { validateCreateUser } from "@/src/lib/users/validation";

// Listado paginado de usuarios en servidor (solo ADMIN según R12)
export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("users:manage");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const result = await listUsersPaginated(request.nextUrl.searchParams);
  return NextResponse.json(result);
}

// Creación de usuario (solo ADMIN según R12)
export async function POST(request: NextRequest) {
  const auth = await requireApiPermission("users:manage");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  const validated = validateCreateUser(body ?? {});
  if (!validated.ok) {
    return NextResponse.json(
      { error: validated.error, field: validated.field },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findUnique({
    where: { email: validated.data.email },
    select: { id: true },
  });

  if (existing) {
    return NextResponse.json(
      {
        error: "Ya existe un usuario registrado con ese correo electrónico.",
        field: "email",
      },
      { status: 409 }
    );
  }

  const created = await prisma.user.create({
    data: {
      name: validated.data.name,
      email: validated.data.email,
      role: validated.data.role,
      passwordHash: hashPassword(validated.data.password),
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ user: created }, { status: 201 });
}
