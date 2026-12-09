import { NextResponse } from "next/server";
import { requireApiPermission, requireApiUser } from "@/src/lib/auth/current-user";
import { readJsonObject, withApiErrorHandling } from "@/src/lib/api/http";
import { getCompanySettings, updateCompanySettings } from "@/src/lib/company/service";

export async function GET() {
  return withApiErrorHandling("company GET", async () => {
    const { errorResponse } = await requireApiUser();
    if (errorResponse) return errorResponse;

    const company = await getCompanySettings();
    return NextResponse.json({ company });
  });
}

export async function PATCH(request: Request) {
  return withApiErrorHandling("company PATCH", async () => {
    const { errorResponse } = await requireApiPermission("company:manage");
    if (errorResponse) return errorResponse;

    const body = await readJsonObject(request);
    if (!body) {
      return NextResponse.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
    }

    const result = await updateCompanySettings({
      businessName: body.businessName,
      rif: body.rif,
      address: body.address,
      phones: body.phones,
      logoDataUrl: body.logoDataUrl,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, field: result.field },
        { status: result.status }
      );
    }

    return NextResponse.json({ company: result.data });
  });
}
