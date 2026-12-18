// Generador vectorial corporativo de Copia PDF fiscal SENIAT (identidad ProSalud + Poppins)

import { PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDateTimeVe, formatDateVe } from "../dates.ts";
import { formatCentsVe, formatRateVe } from "../format.ts";
import { parseDecimalToScaled } from "../money.ts";
import { embedCompanyLogo, loadPdfThemeFonts, type PdfFontSet } from "../pdf/assets.ts";
import {
  drawLogoWatermark,
  drawRightAlignedText,
  drawVoidedWatermark,
  PDF_COLORS,
  PDF_LETTER,
  safePdfText,
  truncateTextToWidth,
  wrapText,
} from "../pdf/layout.ts";
import { formatFiscalItemDescription } from "./calculator.ts";
import {
  TIPO_DOCUMENTO_LABELS,
  type FacturaFiscalDetailDto,
} from "./types.ts";

function fmtBs(val: string): string {
  return formatCentsVe(parseDecimalToScaled(val, 2));
}

// Calcula el equivalente unitario en USD a la tasa BCV oficial con redondeo exacto en céntimos
function fmtUnitUsd(unitBsStr: string, tasaBcvStr: string): string {
  const bsCents = parseDecimalToScaled(unitBsStr, 2);
  const rateScaled = parseDecimalToScaled(tasaBcvStr, 8);
  if (rateScaled <= BigInt(0)) return "0,00";
  const sign = bsCents < BigInt(0) ? BigInt(-1) : BigInt(1);
  const absNum = (bsCents < BigInt(0) ? -bsCents : bsCents) * BigInt(100_000_000);
  const usdCents = sign * ((absNum + rateScaled / BigInt(2)) / rateScaled);
  return formatCentsVe(usdCents);
}

function fmtQty(val: string): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return val;
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(3).replace(/0+$/, "").replace(".", ",");
}

function fmtTasa(val: string): string {
  return formatRateVe(parseDecimalToScaled(val, 8), 4);
}

function drawCenteredText(
  page: PDFPage,
  text: string,
  {
    centerX,
    y,
    font,
    size,
    color = PDF_COLORS.text,
  }: {
    centerX: number;
    y: number;
    font: PDFFont;
    size: number;
    color?: typeof PDF_COLORS.text;
  }
) {
  const safe = safePdfText(text, font);
  const w = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: centerX - w / 2,
    y,
    size,
    font,
    color,
  });
}

function drawTopBrandBar(page: PDFPage) {
  page.drawRectangle({
    x: 0,
    y: PDF_LETTER.height - 4.5,
    width: PDF_LETTER.width * 0.65,
    height: 4.5,
    color: PDF_COLORS.tealDark,
  });
  page.drawRectangle({
    x: PDF_LETTER.width * 0.65,
    y: PDF_LETTER.height - 4.5,
    width: PDF_LETTER.width * 0.35,
    height: 4.5,
    color: PDF_COLORS.greenBrand,
  });
}

function drawFiscalItemsTableHeader(
  page: PDFPage,
  topY: number,
  fonts: PdfFontSet
): number {
  const barH = 19;
  const barY = topY - barH;
  const rightEdge = PDF_LETTER.width - PDF_LETTER.marginX;

  page.drawRectangle({
    x: PDF_LETTER.marginX,
    y: barY,
    width: PDF_LETTER.contentWidth,
    height: barH,
    color: PDF_COLORS.tealDark,
  });

  const textY = barY + 6;
  drawCenteredText(page, "Cant.", {
    centerX: PDF_LETTER.marginX + 18,
    y: textY,
    font: fonts.semiBold,
    size: 7.6,
    color: PDF_COLORS.white,
  });
  page.drawText("Descripción", {
    x: PDF_LETTER.marginX + 40,
    y: textY,
    size: 7.6,
    font: fonts.semiBold,
    color: PDF_COLORS.white,
  });
  drawRightAlignedText(page, "P. Unit. ($)", {
    rightX: rightEdge - 166,
    y: textY,
    font: fonts.semiBold,
    size: 7.6,
    color: PDF_COLORS.white,
  });
  drawRightAlignedText(page, "P. Unit. (Bs.)", {
    rightX: rightEdge - 88,
    y: textY,
    font: fonts.semiBold,
    size: 7.6,
    color: PDF_COLORS.white,
  });
  drawRightAlignedText(page, "Total (Bs.)", {
    rightX: rightEdge - 6,
    y: textY,
    font: fonts.semiBold,
    size: 7.6,
    color: PDF_COLORS.white,
  });

  return barY;
}

function drawFiscalFooters(
  pdfDoc: PDFDocument,
  doc: FacturaFiscalDetailDto,
  fonts: PdfFontSet
) {
  const pages = pdfDoc.getPages();
  const total = pages.length;
  const rightEdge = PDF_LETTER.width - PDF_LETTER.marginX;
  const docShortLabel =
    doc.tipoDocumento === "FACTURA"
      ? `Factura N° ${doc.numeroDocumento}`
      : `${TIPO_DOCUMENTO_LABELS[doc.tipoDocumento]} N° ${doc.numeroDocumento}`;

  pages.forEach((page, idx) => {
    const lineY = 34;
    const legalNotice =
      "Soporte administrativo sin validez fiscal. El original válido es emitido por el medio autorizado por el SENIAT.";
    drawCenteredText(page, legalNotice, {
      centerX: PDF_LETTER.width / 2,
      y: lineY + 6,
      font: fonts.regular,
      size: 7.5,
      color: PDF_COLORS.textSecondary,
    });
    page.drawLine({
      start: { x: PDF_LETTER.marginX, y: lineY },
      end: { x: rightEdge, y: lineY },
      thickness: 0.6,
      color: PDF_COLORS.border,
    });

    const rightFooter = `Copia digital sin derecho a crédito fiscal · ${docShortLabel} · Página ${idx + 1} de ${total}`;
    const safeRight = safePdfText(rightFooter, fonts.medium);
    const rightW = fonts.medium.widthOfTextAtSize(safeRight, 7);
    const leftMaxW = Math.max(60, PDF_LETTER.contentWidth - rightW - 12);

    const leftFooter = [
      doc.emisorRazonSocial,
      `RIF ${doc.emisorRif}`,
      doc.emisorTelefono,
    ]
      .filter(Boolean)
      .join(" · ");

    page.drawText(
      truncateTextToWidth(leftFooter, fonts.regular, 7, leftMaxW),
      {
        x: PDF_LETTER.marginX,
        y: 22,
        size: 7,
        font: fonts.regular,
        color: PDF_COLORS.textSecondary,
      }
    );

    drawRightAlignedText(page, rightFooter, {
      rightX: rightEdge,
      y: 22,
      font: fonts.medium,
      size: 7,
      color: PDF_COLORS.textSecondary,
    });
  });
}

// Genera la Copia PDF Completa con identidad corporativa ProSalud y cumplimiento SENIAT
export async function buildFiscalCopyPdf(
  doc: FacturaFiscalDetailDto,
  logoDataUrl: string | null = null
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    `COPIA ${TIPO_DOCUMENTO_LABELS[doc.tipoDocumento]} N° ${doc.numeroDocumento} - ${doc.emisorRazonSocial}`
  );
  pdfDoc.setAuthor(doc.emisorRazonSocial);
  pdfDoc.setSubject(
    `Copia sin derecho a crédito fiscal - ${TIPO_DOCUMENTO_LABELS[doc.tipoDocumento]} N° ${doc.numeroDocumento}`
  );

  const [fonts, logo] = await Promise.all([
    loadPdfThemeFonts(pdfDoc),
    embedCompanyLogo(pdfDoc, logoDataUrl),
  ]);

  const rightEdge = PDF_LETTER.width - PDF_LETTER.marginX;
  const [fechaEmisionVe, horaEmisionVe] = formatDateTimeVe(
    doc.fechaEmision
  ).split(" ");
  const fechaTasaVe = formatDateVe(doc.fechaTasaBcv);
  const fechaVencVe = doc.fechaVencimiento
    ? formatDateVe(doc.fechaVencimiento)
    : null;

  const createPage = (isContinuation: boolean) => {
    const p = pdfDoc.addPage([PDF_LETTER.width, PDF_LETTER.height]);
    drawTopBrandBar(p);
    drawLogoWatermark(p, logo);

    if (isContinuation) {
      const topY = PDF_LETTER.height - PDF_LETTER.marginTop;
      if (logo) {
        const dims = logo.scaleToFit(96, 30);
        p.drawImage(logo, {
          x: PDF_LETTER.marginX,
          y: topY - dims.height,
          width: dims.width,
          height: dims.height,
        });
      }
      drawRightAlignedText(
        p,
        `${TIPO_DOCUMENTO_LABELS[doc.tipoDocumento]} N° ${doc.numeroDocumento} · Control ${doc.numeroControl}`,
        {
          rightX: rightEdge,
          y: topY - 12,
          font: fonts.semiBold,
          size: 8.5,
          color: PDF_COLORS.tealDark,
        }
      );
      drawRightAlignedText(p, "COPIA DIGITAL · SIN DERECHO A CRÉDITO FISCAL", {
        rightX: rightEdge,
        y: topY - 23,
        font: fonts.medium,
        size: 7.2,
        color: PDF_COLORS.textSecondary,
      });
      const lineY = topY - 36;
      p.drawLine({
        start: { x: PDF_LETTER.marginX, y: lineY },
        end: { x: rightEdge, y: lineY },
        thickness: 0.8,
        color: PDF_COLORS.border,
      });
      return { page: p, cursorY: lineY - 14 };
    }

    return { page: p, cursorY: PDF_LETTER.height - 24 };
  };

  let { page, cursorY } = createPage(false);

  // 1. Encabezado corporativo compacto (2 columnas: Membrete izquierda + Tarjeta documento derecha)
  const headerTopY = cursorY;
  const docCardW = 192;
  const docCardX = rightEdge - docCardW;
  const leftColW = docCardX - PDF_LETTER.marginX - 16;

  // Columna izquierda: Logo + datos del emisor
  let leftY = headerTopY;
  if (logo) {
    const dims = logo.scaleToFit(112, 32);
    page.drawImage(logo, {
      x: PDF_LETTER.marginX,
      y: leftY - dims.height,
      width: dims.width,
      height: dims.height,
    });
    leftY -= dims.height + 13;
  }

  page.drawText(safePdfText(doc.emisorRazonSocial, fonts.bold), {
    x: PDF_LETTER.marginX,
    y: leftY,
    size: 9.6,
    font: fonts.bold,
    color: PDF_COLORS.text,
  });
  leftY -= 11;

  page.drawText(
    safePdfText(`RIF: ${doc.emisorRif}  ·  Tel.: ${doc.emisorTelefono}`, fonts.semiBold),
    {
      x: PDF_LETTER.marginX,
      y: leftY,
      size: 7.8,
      font: fonts.semiBold,
      color: PDF_COLORS.tealDark,
    }
  );
  leftY -= 9.5;

  const emisorDirLines = wrapText(
    doc.emisorDomicilioFiscal,
    fonts.regular,
    7.2,
    leftColW
  );
  for (const line of emisorDirLines.slice(0, 2)) {
    page.drawText(line, {
      x: PDF_LETTER.marginX,
      y: leftY,
      size: 7.2,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    leftY -= 9;
  }

  // Columna derecha: Tarjeta corporativa del documento + pill discreto de copia
  const docCardH = 64;
  const docCardBottomY = headerTopY - docCardH;
  page.drawRectangle({
    x: docCardX,
    y: docCardBottomY,
    width: docCardW,
    height: docCardH,
    color: PDF_COLORS.tealSoft,
    borderColor: PDF_COLORS.tealBorder,
    borderWidth: 0.9,
  });

  drawRightAlignedText(page, TIPO_DOCUMENTO_LABELS[doc.tipoDocumento], {
    rightX: rightEdge - 9,
    y: headerTopY - 12,
    font: fonts.semiBold,
    size: 8,
    color: PDF_COLORS.teal,
  });
  drawRightAlignedText(page, `N° ${doc.numeroDocumento}`, {
    rightX: rightEdge - 9,
    y: headerTopY - 29,
    font: fonts.bold,
    size: 15,
    color: PDF_COLORS.tealDark,
  });
  drawRightAlignedText(page, `Control N° ${doc.numeroControl}`, {
    rightX: rightEdge - 9,
    y: headerTopY - 41,
    font: fonts.medium,
    size: 7.8,
    color: PDF_COLORS.text,
  });

  // Pill discreto debajo dentro/al pie de la tarjeta
  const pillText = "COPIA DIGITAL · SIN DERECHO A CRÉDITO FISCAL";
  const pillTextW = fonts.semiBold.widthOfTextAtSize(pillText, 6);
  const pillW = pillTextW + 10;
  const pillH = 13;
  const pillX = rightEdge - 9 - pillW;
  const pillY = docCardBottomY + 5;
  page.drawRectangle({
    x: pillX,
    y: pillY,
    width: pillW,
    height: pillH,
    color: PDF_COLORS.white,
    borderColor: PDF_COLORS.tealBorder,
    borderWidth: 0.7,
  });
  page.drawText(pillText, {
    x: pillX + 5,
    y: pillY + 4,
    size: 6,
    font: fonts.semiBold,
    color: PDF_COLORS.tealDark,
  });

  cursorY = Math.min(leftY + 2, docCardBottomY) - 8;
  page.drawLine({
    start: { x: PDF_LETTER.marginX, y: cursorY },
    end: { x: rightEdge, y: cursorY },
    thickness: 0.7,
    color: PDF_COLORS.border,
  });
  cursorY -= 9;

  // 2. Bloque compacto de Cliente (izquierda) + Datos de emisión (derecha)
  const cardGap = 10;
  const clientBoxW = 308;
  const metaBoxW = PDF_LETTER.contentWidth - clientBoxW - cardGap;
  const metaBoxX = PDF_LETTER.marginX + clientBoxW + cardGap;

  const clientNameLines = wrapText(
    doc.clienteNombre,
    fonts.bold,
    8.6,
    clientBoxW - 18
  );
  const clientDirLines = wrapText(
    `Domicilio Fiscal: ${doc.clienteDomicilioFiscal}`,
    fonts.regular,
    7.4,
    clientBoxW - 18
  );

  const metaLines: Array<{ label: string; value: string }> = [
    { label: "Emitida:", value: `${fechaEmisionVe} ${horaEmisionVe}` },
    {
      label: "Condición:",
      value:
        doc.condicionPago === "CONTADO"
          ? "Contado"
          : `Crédito (Vence: ${fechaVencVe ?? "—"})`,
    },
    { label: "Tasa BCV:", value: `${fmtTasa(doc.tasaBcv)} Bs/$ (${fechaTasaVe})` },
    { label: "Elaboró:", value: doc.creadoPorNombre },
  ];

  const clientContentH =
    14 + clientNameLines.slice(0, 2).length * 10.5 + 11 + clientDirLines.slice(0, 2).length * 9.5 + 8;
  const metaContentH = 14 + metaLines.length * 11 + 8;
  const infoRowH = Math.max(clientContentH, metaContentH, 60);
  const infoBottomY = cursorY - infoRowH;

  // Tarjeta Cliente
  page.drawRectangle({
    x: PDF_LETTER.marginX,
    y: infoBottomY,
    width: clientBoxW,
    height: infoRowH,
    color: PDF_COLORS.surfaceSubtle,
    borderColor: PDF_COLORS.border,
    borderWidth: 0.7,
  });

  let cy = cursorY - 11;
  page.drawText("CLIENTE", {
    x: PDF_LETTER.marginX + 9,
    y: cy,
    size: 6.8,
    font: fonts.semiBold,
    color: PDF_COLORS.teal,
  });
  cy -= 11;

  for (const line of clientNameLines.slice(0, 2)) {
    page.drawText(line, {
      x: PDF_LETTER.marginX + 9,
      y: cy,
      size: 8.6,
      font: fonts.bold,
      color: PDF_COLORS.text,
    });
    cy -= 10.5;
  }

  page.drawText(
    safePdfText(`RIF / C.I.: ${doc.clienteRif}  ·  Tel.: ${doc.clienteTelefono}`, fonts.medium),
    {
      x: PDF_LETTER.marginX + 9,
      y: cy,
      size: 7.5,
      font: fonts.medium,
      color: PDF_COLORS.text,
    }
  );
  cy -= 10;

  for (const line of clientDirLines.slice(0, 2)) {
    page.drawText(line, {
      x: PDF_LETTER.marginX + 9,
      y: cy,
      size: 7.4,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    cy -= 9.5;
  }

  // Tarjeta Emisión
  page.drawRectangle({
    x: metaBoxX,
    y: infoBottomY,
    width: metaBoxW,
    height: infoRowH,
    color: PDF_COLORS.surfaceSubtle,
    borderColor: PDF_COLORS.border,
    borderWidth: 0.7,
  });

  let my = cursorY - 11;
  page.drawText("DATOS DE EMISIÓN", {
    x: metaBoxX + 9,
    y: my,
    size: 6.8,
    font: fonts.semiBold,
    color: PDF_COLORS.teal,
  });
  my -= 11;

  for (const m of metaLines) {
    const lbl = `${m.label} `;
    const lblW = fonts.regular.widthOfTextAtSize(lbl, 7.4);
    const valText = truncateTextToWidth(
      m.value,
      fonts.semiBold,
      7.4,
      metaBoxW - 18 - lblW
    );
    page.drawText(lbl, {
      x: metaBoxX + 9,
      y: my,
      size: 7.4,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    page.drawText(valText, {
      x: metaBoxX + 9 + lblW,
      y: my,
      size: 7.4,
      font: fonts.semiBold,
      color: PDF_COLORS.text,
    });
    my -= 11;
  }

  cursorY = infoBottomY - 8;

  // Banda de Factura Afectada + motivo de la devolución (solo Nota de Crédito / Débito)
  if (doc.facturaAfectadaNumero) {
    const motivoLines = doc.observaciones
      ? wrapText(
          `Motivo: ${doc.observaciones}`,
          fonts.regular,
          7.5,
          PDF_LETTER.contentWidth - 20
        ).slice(0, 2)
      : [];
    const affH = motivoLines.length > 0 ? 18 + motivoLines.length * 10 + 4 : 20;
    const affY = cursorY - affH;
    page.drawRectangle({
      x: PDF_LETTER.marginX,
      y: affY,
      width: PDF_LETTER.contentWidth,
      height: affH,
      color: PDF_COLORS.tealSoft,
      borderColor: PDF_COLORS.tealBorder,
      borderWidth: 0.7,
    });
    const affText = `Documento Afectado: Factura N° ${doc.facturaAfectadaNumero}  ·  Control N° ${
      doc.facturaAfectadaControl ?? "—"
    }  ·  Fecha: ${
      doc.facturaAfectadaFecha ? formatDateVe(doc.facturaAfectadaFecha) : "—"
    }`;
    page.drawText(safePdfText(affText, fonts.semiBold), {
      x: PDF_LETTER.marginX + 10,
      y: cursorY - 13,
      size: 7.9,
      font: fonts.semiBold,
      color: PDF_COLORS.tealDark,
    });
    motivoLines.forEach((line, idx) => {
      page.drawText(line, {
        x: PDF_LETTER.marginX + 10,
        y: cursorY - 24 - idx * 10,
        size: 7.5,
        font: fonts.regular,
        color: PDF_COLORS.text,
      });
    });
    cursorY = affY - 10;
  }

  // 3. Tabla de ítems densa (maximiza ítems por página)
  cursorY = drawFiscalItemsTableHeader(page, cursorY, fonts);

  const descMaxW = PDF_LETTER.contentWidth - 40 - 232;
  const colCantCenterX = PDF_LETTER.marginX + 18;
  const colDescX = PDF_LETTER.marginX + 40;
  const colUnitUsdRightX = rightEdge - 166;
  const colUnitRightX = rightEdge - 88;
  const colTotalRightX = rightEdge - 6;

  for (let i = 0; i < doc.items.length; i++) {
    const item = doc.items[i];
    const descFull = formatFiscalItemDescription(
      item.descripcion,
      item.tipoImpuesto
    );
    const descLines = wrapText(descFull, fonts.regular, 7.8, descMaxW);
    const rowH = Math.max(16, descLines.length * 9.5 + 6);

    if (cursorY - rowH < PDF_LETTER.marginBottom + 115) {
      if (doc.estado === "ANULADA") drawVoidedWatermark(page, fonts);
      const next = createPage(true);
      page = next.page;
      cursorY = drawFiscalItemsTableHeader(page, next.cursorY, fonts);
    }

    const rowBottomY = cursorY - rowH;
    if (i % 2 === 1) {
      page.drawRectangle({
        x: PDF_LETTER.marginX,
        y: rowBottomY,
        width: PDF_LETTER.contentWidth,
        height: rowH,
        color: PDF_COLORS.surfaceStripe,
      });
    }

    const textTopY = cursorY - 10.5;
    drawCenteredText(page, fmtQty(item.cantidad), {
      centerX: colCantCenterX,
      y: textTopY,
      font: fonts.semiBold,
      size: 7.8,
      color: PDF_COLORS.tealDark,
    });

    descLines.forEach((line, lIdx) => {
      page.drawText(line, {
        x: colDescX,
        y: textTopY - lIdx * 9.5,
        size: 7.8,
        font: fonts.regular,
        color: PDF_COLORS.text,
      });
    });

    drawRightAlignedText(
      page,
      fmtUnitUsd(item.precioUnitarioBaseBs, doc.tasaBcv),
      {
        rightX: colUnitUsdRightX,
        y: textTopY,
        font: fonts.regular,
        size: 7.8,
        color: PDF_COLORS.textSecondary,
      }
    );
    drawRightAlignedText(page, fmtBs(item.precioUnitarioBaseBs), {
      rightX: colUnitRightX,
      y: textTopY,
      font: fonts.regular,
      size: 7.8,
      color: PDF_COLORS.textSecondary,
    });
    drawRightAlignedText(page, fmtBs(item.subtotalBaseBs), {
      rightX: colTotalRightX,
      y: textTopY,
      font: fonts.semiBold,
      size: 7.8,
      color: PDF_COLORS.text,
    });

    page.drawLine({
      start: { x: PDF_LETTER.marginX, y: rowBottomY },
      end: { x: rightEdge, y: rowBottomY },
      thickness: 0.45,
      color: PDF_COLORS.border,
    });

    cursorY = rowBottomY;
  }

  // 4. Bloque inferior equilibrado (Izquierda: Leyenda BCV + Obs | Derecha: Desglose Tributario)
  cursorY -= 16;

  const totalsBoxW = 236;
  const totalsBoxX = rightEdge - totalsBoxW;
  const leftNoteW = totalsBoxX - PDF_LETTER.marginX - 16;

  const hasReduced8 = Number(doc.baseImponible8Bs) > 0;
  const hasIgtf = Number(doc.igtf3Bs) > 0;
  const taxRows: Array<{ label: string; value: string }> = [
    { label: "Monto Exento (E)", value: `${fmtBs(doc.subtotalExentoBs)} Bs.` },
    { label: "Base Imponible (16%)", value: `${fmtBs(doc.baseImponible16Bs)} Bs.` },
    { label: "IVA (16%)", value: `${fmtBs(doc.iva16Bs)} Bs.` },
  ];
  if (hasReduced8) {
    taxRows.push(
      { label: "Base Imponible (8%)", value: `${fmtBs(doc.baseImponible8Bs)} Bs.` },
      { label: "IVA (8%)", value: `${fmtBs(doc.iva8Bs)} Bs.` }
    );
  }
  if (hasIgtf) {
    taxRows.push(
      { label: "Base Imponible IGTF (3%)", value: `${fmtBs(doc.baseIgtfBs)} Bs.` },
      { label: "IGTF (3%)", value: `${fmtBs(doc.igtf3Bs)} Bs.` }
    );
  }

  const totalBandH = 26;
  const totalsCardH = 12 + taxRows.length * 14 + 8 + totalBandH;

  if (cursorY - totalsCardH < PDF_LETTER.marginBottom + 10) {
    if (doc.estado === "ANULADA") drawVoidedWatermark(page, fonts);
    const next = createPage(true);
    page = next.page;
    cursorY = next.cursorY;
  }

  // Caja izquierda: Referencia destacada Tasa Oficial BCV + observaciones opcionales
  const bcvDetailText = `Calculado a tasa BCV ${fmtTasa(
    doc.tasaBcv
  )} Bs./USD del ${fechaTasaVe}.`;
  const bcvLines = wrapText(bcvDetailText, fonts.regular, 7.6, leftNoteW - 20);
  const obsLines =
    doc.observaciones && !doc.facturaAfectadaNumero
      ? wrapText(
          `Observaciones: ${doc.observaciones}`,
          fonts.regular,
          7.6,
          leftNoteW - 20
        )
      : [];

  const leftCardH = Math.max(
    60,
    34 + bcvLines.length * 10.5 + (obsLines.length > 0 ? 8 + obsLines.length * 10 : 0) + 10
  );
  const leftCardBottomY = cursorY - leftCardH;

  page.drawRectangle({
    x: PDF_LETTER.marginX,
    y: leftCardBottomY,
    width: leftNoteW,
    height: leftCardH,
    color: PDF_COLORS.surfaceSubtle,
    borderColor: PDF_COLORS.border,
    borderWidth: 0.7,
  });

  let ly = cursorY - 14;
  page.drawText("REFERENCIA TASA OFICIAL BCV", {
    x: PDF_LETTER.marginX + 10,
    y: ly,
    size: 6.9,
    font: fonts.semiBold,
    color: PDF_COLORS.teal,
  });
  ly -= 15;

  page.drawText(safePdfText(`USD ${fmtBs(doc.totalRefUsdBcv)}`, fonts.bold), {
    x: PDF_LETTER.marginX + 10,
    y: ly,
    size: 12,
    font: fonts.bold,
    color: PDF_COLORS.tealDark,
  });
  ly -= 12;

  for (const line of bcvLines) {
    page.drawText(line, {
      x: PDF_LETTER.marginX + 10,
      y: ly,
      size: 7.6,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    ly -= 10.5;
  }

  if (obsLines.length > 0) {
    ly -= 4;
    for (const line of obsLines.slice(0, 4)) {
      page.drawText(line, {
        x: PDF_LETTER.marginX + 10,
        y: ly,
        size: 7.6,
        font: fonts.regular,
        color: PDF_COLORS.textSecondary,
      });
      ly -= 10;
    }
  }

  // Caja derecha: Desglose tributario + franja corporativa de alto contraste TOTAL A PAGAR
  const totalsBottomY = cursorY - totalsCardH;
  page.drawRectangle({
    x: totalsBoxX,
    y: totalsBottomY,
    width: totalsBoxW,
    height: totalsCardH,
    color: PDF_COLORS.white,
    borderColor: PDF_COLORS.border,
    borderWidth: 0.8,
  });

  let ty = cursorY - 14;
  for (const r of taxRows) {
    page.drawText(r.label, {
      x: totalsBoxX + 10,
      y: ty,
      size: 8,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    drawRightAlignedText(page, r.value, {
      rightX: rightEdge - 10,
      y: ty,
      font: fonts.medium,
      size: 8,
      color: PDF_COLORS.text,
    });
    ty -= 14;
  }

  // Franja destacada de alto contraste TOTAL A PAGAR (Bs.)
  page.drawRectangle({
    x: totalsBoxX,
    y: totalsBottomY,
    width: totalsBoxW,
    height: totalBandH,
    color: PDF_COLORS.tealDark,
  });
  page.drawText("TOTAL A PAGAR (Bs.)", {
    x: totalsBoxX + 10,
    y: totalsBottomY + 9,
    size: 8.6,
    font: fonts.bold,
    color: PDF_COLORS.white,
  });
  drawRightAlignedText(page, `${fmtBs(doc.totalBs)} Bs.`, {
    rightX: rightEdge - 10,
    y: totalsBottomY + 8.5,
    font: fonts.bold,
    size: 10.5,
    color: PDF_COLORS.white,
  });

  // 5. Estado ANULADA (sello diagonal + nota de anulación)
  if (doc.estado === "ANULADA") {
    drawVoidedWatermark(page, fonts);
    const voidNoteY = Math.min(leftCardBottomY, totalsBottomY) - 18;
    if (voidNoteY > PDF_LETTER.marginBottom + 8) {
      const voidMsg = `DOCUMENTO ANULADO el ${
        doc.anuladaEn ? formatDateTimeVe(doc.anuladaEn) : "—"
      }${doc.motivoAnulacion ? ` · Motivo: ${doc.motivoAnulacion}` : ""}`;
      page.drawText(
        truncateTextToWidth(voidMsg, fonts.semiBold, 7.6, PDF_LETTER.contentWidth),
        {
          x: PDF_LETTER.marginX,
          y: voidNoteY,
          size: 7.6,
          font: fonts.semiBold,
          color: PDF_COLORS.dangerText,
        }
      );
    }
  }

  // 6. Pie de página corporativo en todas las páginas
  drawFiscalFooters(pdfDoc, doc, fonts);

  return pdfDoc.save();
}
