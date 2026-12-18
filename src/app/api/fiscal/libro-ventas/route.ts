import { NextResponse, type NextRequest } from "next/server";
import { requireApiPermission } from "@/src/lib/auth/current-user";
import { getCaracasCalendarDate } from "@/src/lib/dates";
import {
  buildLibroVentasReport,
  generateLibroVentasCsv,
  generateLibroVentasXlsx,
} from "@/src/lib/fiscal/libro-ventas";

export async function GET(request: NextRequest) {
  const auth = await requireApiPermission("fiscal:read");
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const sp = request.nextUrl.searchParams;
    const nowCal = getCaracasCalendarDate();
    const year = Number(sp.get("year")) || nowCal.year;
    const month = Number(sp.get("month")) || nowCal.month;
    const format = (sp.get("format") ?? "json").toLowerCase();

    if (month < 1 || month > 12 || year < 2000 || year > 2100) {
      return NextResponse.json(
        { error: "Mes o año inválido para el Libro de Ventas." },
        { status: 400 }
      );
    }

    const report = await buildLibroVentasReport(year, month);
    const period = `${year}-${String(month).padStart(2, "0")}`;

    if (format === "xlsx") {
      const buffer = await generateLibroVentasXlsx(report);
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Libro_Ventas_SENIAT_${period}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "csv") {
      const csv = generateLibroVentasCsv(report);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="Libro_Ventas_SENIAT_${period}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json(report);
  } catch (err) {
    console.error("[GET /api/fiscal/libro-ventas]", err);
    return NextResponse.json(
      { error: "No se pudo generar el Libro de Ventas." },
      { status: 500 }
    );
  }
}
