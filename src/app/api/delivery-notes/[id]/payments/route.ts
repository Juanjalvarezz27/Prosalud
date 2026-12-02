import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import {
  listPaymentsForDeliveryNote,
  registerDeliveryNotePayment,
  type RegisterPaymentPayload,
} from "@/src/lib/payments/service";

interface NotePaymentsParams {
  params: Promise<{ id: string }>;
}

// Consulta historial de pagos de una nota de entrega (7.8)
export async function GET(_request: NextRequest, { params }: NotePaymentsParams) {
  const auth = await requireApiPermission("notes:read");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await params;
  const payments = await listPaymentsForDeliveryNote(id);
  return NextResponse.json({ payments });
}

// Registra un pago atómico sobre una nota de entrega (7.2 - 7.7 / R12)
export async function POST(request: NextRequest, { params }: NotePaymentsParams) {
  const auth = await requireApiPermission("payments:create");
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await params;
  const body = (await request.json().catch(() => null)) as RegisterPaymentPayload | null;
  if (!body) {
    return NextResponse.json(
      { error: "Cuerpo de solicitud inválido." },
      { status: 400 }
    );
  }

  const result = await registerDeliveryNotePayment(id, body, {
    id: auth.user.id,
    name: auth.user.name,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ payment: result.data }, { status: 201 });
}
