// Libro de Ventas SENIAT (Venezuela): consulta mensual + exportación Excel (.xlsx con fórmulas) y CSV UTF-8 BOM

import ExcelJS from "exceljs";
import { formatDateVe, getCaracasMonthRange } from "../dates.ts";
import { centsToDecimalString, parseDecimalToScaled } from "../money.ts";
import { prisma } from "../prisma.ts";
import { ensureFiscalConfig } from "./service.ts";
import type { EstadoDocumentoFiscal, TipoDocumentoFiscal } from "./types.ts";

export interface LibroVentasRow {
  numeroOperacion: number;
  id: string;
  fecha: string;
  rifCliente: string;
  nombreCliente: string;
  tipoDocumento: TipoDocumentoFiscal;
  tipoDocumentoLabel: string;
  numeroFactura: string;
  numeroControl: string;
  numeroNotaDebito: string;
  numeroNotaCredito: string;
  numeroFacturaAfectada: string;
  estado: EstadoDocumentoFiscal;
  totalVentasIncIvaBs: string;
  ventasExentasBs: string;
  baseImponible16Bs: string;
  alicuotaPct: string;
  impuestoIva16Bs: string;
  baseImponible8Bs: string;
  impuestoIva8Bs: string;
  igtf3Bs: string;
}

export interface LibroVentasReport {
  year: number;
  month: number;
  emisorRazonSocial: string;
  emisorRif: string;
  rows: LibroVentasRow[];
  totales: {
    totalVentasIncIvaBs: string;
    ventasExentasBs: string;
    baseImponible16Bs: string;
    impuestoIva16Bs: string;
    baseImponible8Bs: string;
    impuestoIva8Bs: string;
    igtf3Bs: string;
  };
}

const TIPO_CORTO: Record<TipoDocumentoFiscal, string> = {
  FACTURA: "FACT",
  NOTA_CREDITO: "NC",
  NOTA_DEBITO: "ND",
};

// Construye el Libro de Ventas oficial para el mes/año en hora de Caracas
export async function buildLibroVentasReport(
  year: number,
  month: number
): Promise<LibroVentasReport> {
  const { start, endExclusive } = getCaracasMonthRange(year, month);
  const [config, docs] = await Promise.all([
    ensureFiscalConfig(),
    prisma.facturaFiscal.findMany({
      where: {
        fechaEmision: { gte: start, lt: endExclusive },
      },
      orderBy: [{ fechaEmision: "asc" }, { numeroDocumento: "asc" }],
      include: {
        facturaAfectada: { select: { numeroDocumento: true } },
      },
    }),
  ]);

  let sumTotalIncIva = 0n;
  let sumExento = 0n;
  let sumBase16 = 0n;
  let sumIva16 = 0n;
  let sumBase8 = 0n;
  let sumIva8 = 0n;
  let sumIgtf = 0n;

  const rows: LibroVentasRow[] = docs.map((doc, idx) => {
    const isVoided = doc.estado === "ANULADA";
    const sign = doc.tipoDocumento === "NOTA_CREDITO" ? -1n : 1n;

    const totalCents = isVoided
      ? 0n
      : sign * parseDecimalToScaled(doc.totalAntesIgtfBs.toString(), 2);
    const exentoCents = isVoided
      ? 0n
      : sign * parseDecimalToScaled(doc.subtotalExentoBs.toString(), 2);
    const base16Cents = isVoided
      ? 0n
      : sign * parseDecimalToScaled(doc.baseImponible16Bs.toString(), 2);
    const iva16Cents = isVoided
      ? 0n
      : sign * parseDecimalToScaled(doc.iva16Bs.toString(), 2);
    const base8Cents = isVoided
      ? 0n
      : sign * parseDecimalToScaled(doc.baseImponible8Bs.toString(), 2);
    const iva8Cents = isVoided
      ? 0n
      : sign * parseDecimalToScaled(doc.iva8Bs.toString(), 2);
    const igtfCents = isVoided
      ? 0n
      : sign * parseDecimalToScaled(doc.igtf3Bs.toString(), 2);

    sumTotalIncIva += totalCents;
    sumExento += exentoCents;
    sumBase16 += base16Cents;
    sumIva16 += iva16Cents;
    sumBase8 += base8Cents;
    sumIva8 += iva8Cents;
    sumIgtf += igtfCents;

    const alicuotaPct =
      base16Cents !== 0n && base8Cents !== 0n
        ? "16% / 8%"
        : base16Cents !== 0n
          ? "16%"
          : base8Cents !== 0n
            ? "8%"
            : "0%";

    return {
      numeroOperacion: idx + 1,
      id: doc.id,
      fecha: formatDateVe(doc.fechaEmision),
      rifCliente: doc.clienteRif,
      nombreCliente: doc.clienteNombre,
      tipoDocumento: doc.tipoDocumento,
      tipoDocumentoLabel: TIPO_CORTO[doc.tipoDocumento],
      numeroFactura: doc.tipoDocumento === "FACTURA" ? doc.numeroDocumento : "",
      numeroControl: doc.numeroControl,
      numeroNotaDebito:
        doc.tipoDocumento === "NOTA_DEBITO" ? doc.numeroDocumento : "",
      numeroNotaCredito:
        doc.tipoDocumento === "NOTA_CREDITO" ? doc.numeroDocumento : "",
      numeroFacturaAfectada: doc.facturaAfectada?.numeroDocumento ?? "",
      estado: doc.estado,
      totalVentasIncIvaBs: centsToDecimalString(totalCents),
      ventasExentasBs: centsToDecimalString(exentoCents),
      baseImponible16Bs: centsToDecimalString(base16Cents),
      alicuotaPct,
      impuestoIva16Bs: centsToDecimalString(iva16Cents),
      baseImponible8Bs: centsToDecimalString(base8Cents),
      impuestoIva8Bs: centsToDecimalString(iva8Cents),
      igtf3Bs: centsToDecimalString(igtfCents),
    };
  });

  return {
    year,
    month,
    emisorRazonSocial: config.razonSocial,
    emisorRif: config.rif,
    rows,
    totales: {
      totalVentasIncIvaBs: centsToDecimalString(sumTotalIncIva),
      ventasExentasBs: centsToDecimalString(sumExento),
      baseImponible16Bs: centsToDecimalString(sumBase16),
      impuestoIva16Bs: centsToDecimalString(sumIva16),
      baseImponible8Bs: centsToDecimalString(sumBase8),
      impuestoIva8Bs: centsToDecimalString(sumIva8),
      igtf3Bs: centsToDecimalString(sumIgtf),
    },
  };
}

const HEADERS = [
  "N° Operación",
  "Fecha",
  "RIF Cliente",
  "Nombre / Razón Social",
  "Tipo Doc.",
  "N° Factura",
  "N° Control",
  "N° Nota Débito",
  "N° Nota Crédito",
  "N° Factura Afectada",
  "Estado",
  "Total Ventas inc. IVA (Bs.)",
  "Ventas Exentas (Bs.)",
  "Base Imponible 16% (Bs.)",
  "Alícuota %",
  "Impuesto IVA 16% (Bs.)",
  "Base Imponible 8% (Bs.)",
  "Impuesto IVA 8% (Bs.)",
  "IGTF 3% (Bs.)",
];

// Genera archivo Excel (.xlsx) oficial con totales formulados
export async function generateLibroVentasXlsx(
  report: LibroVentasReport
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = report.emisorRazonSocial;
  workbook.created = new Date();

  const periodLabel = `${String(report.month).padStart(2, "0")}-${report.year}`;
  const sheet = workbook.addWorksheet(`Libro Ventas ${periodLabel}`);

  // Encabezado fiscal
  sheet.mergeCells("A1:S1");
  sheet.getCell("A1").value = `${report.emisorRazonSocial} — RIF: ${report.emisorRif}`;
  sheet.getCell("A1").font = { bold: true, size: 12 };

  sheet.mergeCells("A2:S2");
  sheet.getCell("A2").value = `LIBRO DE VENTAS — PERÍODO ${periodLabel}`;
  sheet.getCell("A2").font = { bold: true, size: 11 };

  const headerRowIdx = 4;
  const headerRow = sheet.getRow(headerRowIdx);
  headerRow.values = HEADERS;
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF146E7B" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  headerRow.height = 28;

  const firstDataRow = headerRowIdx + 1;

  for (const row of report.rows) {
    const added = sheet.addRow([
      row.numeroOperacion,
      row.fecha,
      row.rifCliente,
      row.nombreCliente,
      row.tipoDocumentoLabel,
      row.numeroFactura,
      row.numeroControl,
      row.numeroNotaDebito,
      row.numeroNotaCredito,
      row.numeroFacturaAfectada,
      row.estado,
      Number(row.totalVentasIncIvaBs),
      Number(row.ventasExentasBs),
      Number(row.baseImponible16Bs),
      row.alicuotaPct,
      Number(row.impuestoIva16Bs),
      Number(row.baseImponible8Bs),
      Number(row.impuestoIva8Bs),
      Number(row.igtf3Bs),
    ]);
    for (const colIdx of [12, 13, 14, 16, 17, 18, 19]) {
      added.getCell(colIdx).numFmt = "#,##0.00";
    }
  }

  const lastDataRow = firstDataRow + report.rows.length - 1;
  const totalRowIdx = lastDataRow + 1;

  if (report.rows.length > 0) {
    const totalRow = sheet.getRow(totalRowIdx);
    totalRow.getCell(11).value = "TOTALES";
    totalRow.getCell(12).value = { formula: `SUM(L${firstDataRow}:L${lastDataRow})` };
    totalRow.getCell(13).value = { formula: `SUM(M${firstDataRow}:M${lastDataRow})` };
    totalRow.getCell(14).value = { formula: `SUM(N${firstDataRow}:N${lastDataRow})` };
    totalRow.getCell(16).value = { formula: `SUM(P${firstDataRow}:P${lastDataRow})` };
    totalRow.getCell(17).value = { formula: `SUM(Q${firstDataRow}:Q${lastDataRow})` };
    totalRow.getCell(18).value = { formula: `SUM(R${firstDataRow}:R${lastDataRow})` };
    totalRow.getCell(19).value = { formula: `SUM(S${firstDataRow}:S${lastDataRow})` };
    totalRow.font = { bold: true };
    for (const colIdx of [12, 13, 14, 16, 17, 18, 19]) {
      totalRow.getCell(colIdx).numFmt = "#,##0.00";
    }
  }

  const widths = [12, 13, 16, 30, 10, 15, 16, 15, 15, 16, 12, 18, 16, 18, 11, 18, 16, 16, 14];
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",;\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// Genera CSV UTF-8 con BOM listo para Excel en español / sistemas contables
export function generateLibroVentasCsv(report: LibroVentasReport): string {
  const lines: string[] = [];
  lines.push(HEADERS.map(escapeCsvCell).join(";"));

  for (const r of report.rows) {
    lines.push(
      [
        r.numeroOperacion,
        r.fecha,
        r.rifCliente,
        r.nombreCliente,
        r.tipoDocumentoLabel,
        r.numeroFactura,
        r.numeroControl,
        r.numeroNotaDebito,
        r.numeroNotaCredito,
        r.numeroFacturaAfectada,
        r.estado,
        r.totalVentasIncIvaBs.replace(".", ","),
        r.ventasExentasBs.replace(".", ","),
        r.baseImponible16Bs.replace(".", ","),
        r.alicuotaPct,
        r.impuestoIva16Bs.replace(".", ","),
        r.baseImponible8Bs.replace(".", ","),
        r.impuestoIva8Bs.replace(".", ","),
        r.igtf3Bs.replace(".", ","),
      ]
        .map(escapeCsvCell)
        .join(";")
    );
  }

  lines.push(
    [
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "TOTALES",
      report.totales.totalVentasIncIvaBs.replace(".", ","),
      report.totales.ventasExentasBs.replace(".", ","),
      report.totales.baseImponible16Bs.replace(".", ","),
      "",
      report.totales.impuestoIva16Bs.replace(".", ","),
      report.totales.baseImponible8Bs.replace(".", ","),
      report.totales.impuestoIva8Bs.replace(".", ","),
      report.totales.igtf3Bs.replace(".", ","),
    ]
      .map(escapeCsvCell)
      .join(";")
  );

  return `\uFEFF${lines.join("\r\n")}`;
}
