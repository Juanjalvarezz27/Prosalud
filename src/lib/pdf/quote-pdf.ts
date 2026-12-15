import { PDFDocument } from "pdf-lib";
import { formatPhoneDisplay } from "../clients/normalize.ts";
import type { CompanySettingsData } from "../company/validation.ts";
import {
  formatDateTimeVe,
  formatDateVe,
  getCaracasDayStartUtc,
  getQuoteValidUntil,
} from "../dates.ts";
import { formatNumberVe } from "../format.ts";
import { convertRefCentsToBsCents, parseCents, parseRate } from "../money.ts";
import type { QuoteDetail } from "../quotes/queries.ts";
import { embedCompanyLogo, loadPdfThemeFonts } from "./assets.ts";
import {
  drawCompanyDocumentHeader,
  drawPageFooters,
  drawRightAlignedText,
  PDF_COLORS,
  PDF_LETTER,
  safePdfText,
  wrapText,
} from "./layout.ts";

const TABLE_COLS = {
  qtyX: PDF_LETTER.marginX + 6,
  descX: PDF_LETTER.marginX + 44,
  descMaxW: 212,
  unitDivRightX: PDF_LETTER.marginX + 330,
  unitRefRightX: PDF_LETTER.marginX + 396,
  totalDivRightX: PDF_LETTER.marginX + 466,
  totalRefRightX: PDF_LETTER.width - PDF_LETTER.marginX - 8,
} as const;

function drawQuoteTableHeader(
  page: ReturnType<PDFDocument["addPage"]>,
  topY: number,
  fonts: Awaited<ReturnType<typeof loadPdfThemeFonts>>
): number {
  const barHeight = 23;
  const barY = topY - barHeight;

  page.drawRectangle({
    x: PDF_LETTER.marginX,
    y: barY,
    width: PDF_LETTER.contentWidth,
    height: barHeight,
    color: PDF_COLORS.tealDark,
  });

  const textY = barY + 7.5;
  page.drawText("Cant.", {
    x: TABLE_COLS.qtyX,
    y: textY,
    size: 8,
    font: fonts.semiBold,
    color: PDF_COLORS.white,
  });
  page.drawText("Descripción", {
    x: TABLE_COLS.descX,
    y: textY,
    size: 8,
    font: fonts.semiBold,
    color: PDF_COLORS.white,
  });
  drawRightAlignedText(page, "Unit. Div.$", {
    rightX: TABLE_COLS.unitDivRightX,
    y: textY,
    font: fonts.semiBold,
    size: 8,
    color: PDF_COLORS.white,
  });
  drawRightAlignedText(page, "Unit. Ref.$", {
    rightX: TABLE_COLS.unitRefRightX,
    y: textY,
    font: fonts.semiBold,
    size: 8,
    color: PDF_COLORS.white,
  });
  drawRightAlignedText(page, "Tot. Div.$", {
    rightX: TABLE_COLS.totalDivRightX,
    y: textY,
    font: fonts.semiBold,
    size: 8,
    color: PDF_COLORS.white,
  });
  drawRightAlignedText(page, "Tot. Ref.$", {
    rightX: TABLE_COLS.totalRefRightX,
    y: textY,
    font: fonts.semiBold,
    size: 8,
    color: PDF_COLORS.white,
  });

  return barY;
}

// Genera el PDF formal de la cotización en tamaño carta con valores congelados (8.2)
export async function buildQuotePdf(
  quote: QuoteDetail,
  company: CompanySettingsData
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Cotización ${quote.quoteNumber} - ${company.businessName}`);
  pdfDoc.setAuthor(company.businessName);
  pdfDoc.setSubject(`Cotización ${quote.quoteNumber}`);

  const [fonts, logo] = await Promise.all([
    loadPdfThemeFonts(pdfDoc),
    embedCompanyLogo(pdfDoc, company.logoDataUrl),
  ]);

  const validUntilStr = formatDateVe(getQuoteValidUntil(quote.createdAt));
  const issuedAtStr = formatDateTimeVe(quote.createdAt);
  const bcvRateDateStr = formatDateVe(getCaracasDayStartUtc(quote.bcvRateDate));
  const bcvRateFormatted = `${formatNumberVe(quote.bcvRate, 2)} Bs/$`;
  const rightEdge = PDF_LETTER.width - PDF_LETTER.marginX;

  let page = pdfDoc.addPage([PDF_LETTER.width, PDF_LETTER.height]);
  let cursorY = drawCompanyDocumentHeader(page, {
    company,
    logo,
    fonts,
  });

  // Banda editorial superior: Título y número de cotización a la izquierda, metadatos a la derecha (sin cajas)
  const titleTopY = cursorY;
  page.drawText("COTIZACIÓN", {
    x: PDF_LETTER.marginX,
    y: titleTopY - 2,
    size: 8.5,
    font: fonts.semiBold,
    color: PDF_COLORS.teal,
  });
  page.drawText(safePdfText(quote.quoteNumber, fonts.bold), {
    x: PDF_LETTER.marginX,
    y: titleTopY - 23,
    size: 20,
    font: fonts.bold,
    color: PDF_COLORS.tealDark,
  });

  const statusLine = quote.isConverted
    ? `Convertida en Nota de Entrega N° ${quote.convertedToNoteNumber ?? "—"}`
    : `Válida por 7 días · Hasta el ${validUntilStr}`;
  const statusColor = quote.isConverted
    ? PDF_COLORS.teal
    : quote.validity.daysRemaining <= 1
      ? PDF_COLORS.warnText
      : PDF_COLORS.green;
  page.drawText(safePdfText(statusLine, fonts.medium), {
    x: PDF_LETTER.marginX,
    y: titleTopY - 38,
    size: 8.4,
    font: fonts.medium,
    color: statusColor,
  });

  // Metadatos alineados a la derecha en texto limpio
  const metaRightRows = [
    { label: "Emitida", value: issuedAtStr },
    { label: "Tasa BCV", value: `${bcvRateFormatted} (${bcvRateDateStr})` },
    { label: "Elaboró", value: quote.creatorName },
  ];
  let metaY = titleTopY - 3;
  for (const row of metaRightRows) {
    const labelStr = `${row.label}: `;
    const valueStr = safePdfText(row.value, fonts.semiBold);
    const valueW = fonts.semiBold.widthOfTextAtSize(valueStr, 8.2);
    const labelW = fonts.regular.widthOfTextAtSize(labelStr, 8.2);

    page.drawText(labelStr, {
      x: rightEdge - valueW - labelW,
      y: metaY,
      size: 8.2,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    page.drawText(valueStr, {
      x: rightEdge - valueW,
      y: metaY,
      size: 8.2,
      font: fonts.semiBold,
      color: PDF_COLORS.text,
    });
    metaY -= 14;
  }

  // Franja de cliente minimalista (acento lateral teal, sin recuadro cerrado)
  cursorY = Math.min(titleTopY - 46, metaY) - 10;
  const clientNameLines = wrapText(quote.clientName, fonts.bold, 10, PDF_LETTER.contentWidth - 28).slice(
    0,
    2
  );
  const clientAddressLines = quote.clientAddress
    ? wrapText(quote.clientAddress, fonts.regular, 8, PDF_LETTER.contentWidth - 28).slice(0, 2)
    : [];

  const clientBlockH =
    26 + clientNameLines.length * 12.5 + clientAddressLines.length * 10.5;
  const clientBlockY = cursorY - clientBlockH;

  page.drawRectangle({
    x: PDF_LETTER.marginX,
    y: clientBlockY,
    width: PDF_LETTER.contentWidth,
    height: clientBlockH,
    color: PDF_COLORS.surfaceSubtle,
  });
  page.drawRectangle({
    x: PDF_LETTER.marginX,
    y: clientBlockY,
    width: 3,
    height: clientBlockH,
    color: PDF_COLORS.tealDark,
  });

  let cY = cursorY - 12;
  page.drawText("CLIENTE", {
    x: PDF_LETTER.marginX + 12,
    y: cY,
    size: 7.2,
    font: fonts.semiBold,
    color: PDF_COLORS.teal,
  });
  cY -= 12.5;

  for (const line of clientNameLines) {
    page.drawText(line, {
      x: PDF_LETTER.marginX + 12,
      y: cY,
      size: 10,
      font: fonts.bold,
      color: PDF_COLORS.text,
    });
    cY -= 12.5;
  }

  const clientMetaParts: string[] = [`RIF: ${quote.clientRif ?? "No indicado"}`];
  if (quote.clientPhone) {
    clientMetaParts.push(`Tel.: ${formatPhoneDisplay(quote.clientPhone)}`);
  }
  page.drawText(safePdfText(clientMetaParts.join("  ·  "), fonts.medium), {
    x: PDF_LETTER.marginX + 12,
    y: cY,
    size: 8,
    font: fonts.medium,
    color: PDF_COLORS.textSecondary,
  });
  cY -= 10.5;

  for (const line of clientAddressLines) {
    page.drawText(line, {
      x: PDF_LETTER.marginX + 12,
      y: cY,
      size: 7.9,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    cY -= 10.5;
  }

  cursorY = clientBlockY - 14;
  cursorY = drawQuoteTableHeader(page, cursorY, fonts);

  // Filas de productos con salto automático de página
  quote.items.forEach((item, index) => {
    const descLines = wrapText(item.description, fonts.medium, 8.3, TABLE_COLS.descMaxW);
    const hasDiscount = item.discountLineRef > 0;
    const hasForaneoItem =
      item.priceReferencialForaneo != null && item.totalRefForaneo != null;
    const extraMetaLines = (hasDiscount ? 1 : 0) + (hasForaneoItem ? 1 : 0);
    const rowHeight = Math.max(
      23,
      descLines.length * 10.5 + extraMetaLines * 10.5 + 11
    );

    if (cursorY - rowHeight < PDF_LETTER.marginBottom + 12) {
      page = pdfDoc.addPage([PDF_LETTER.width, PDF_LETTER.height]);
      cursorY = drawCompanyDocumentHeader(page, {
        company,
        logo,
        fonts,
        compact: true,
        compactRightLabel: `COTIZACIÓN ${quote.quoteNumber}`,
      });
      cursorY = drawQuoteTableHeader(page, cursorY, fonts);
    }

    const rowBottomY = cursorY - rowHeight;
    if (index % 2 === 1) {
      page.drawRectangle({
        x: PDF_LETTER.marginX,
        y: rowBottomY,
        width: PDF_LETTER.contentWidth,
        height: rowHeight,
        color: PDF_COLORS.surfaceStripe,
      });
    }

    page.drawLine({
      start: { x: PDF_LETTER.marginX, y: rowBottomY },
      end: { x: rightEdge, y: rowBottomY },
      thickness: 0.45,
      color: PDF_COLORS.border,
    });

    const firstLineY = cursorY - 14.5;
    page.drawText(String(item.quantity), {
      x: TABLE_COLS.qtyX,
      y: firstLineY,
      size: 8.3,
      font: fonts.semiBold,
      color: PDF_COLORS.text,
    });

    let lineY = firstLineY;
    for (const dLine of descLines) {
      page.drawText(dLine, {
        x: TABLE_COLS.descX,
        y: lineY,
        size: 8.3,
        font: fonts.medium,
        color: PDF_COLORS.text,
      });
      lineY -= 10.5;
    }

    if (hasDiscount) {
      const lineDiscountDivisas = Math.max(
        0,
        Math.round((item.quantity * Number(item.priceDivisas) - item.totalDivisas) * 100) / 100
      );
      page.drawText(
        safePdfText(
          `Descuento línea: ${lineDiscountDivisas > 0 ? `-$${formatNumberVe(lineDiscountDivisas)} efec. / ` : ""}-$${formatNumberVe(item.discountLineRef)} ref.`,
          fonts.medium
        ),
        {
          x: TABLE_COLS.descX,
          y: lineY,
          size: 7.2,
          font: fonts.medium,
          color: PDF_COLORS.warnText,
        }
      );
      lineY -= 10.5;
    }

    if (hasForaneoItem) {
      page.drawText(
        safePdfText(
          `Ref. Foráneo: $${formatNumberVe(item.priceReferencialForaneo!)} unit. · $${formatNumberVe(item.totalRefForaneo!)} tot.`,
          fonts.medium
        ),
        {
          x: TABLE_COLS.descX,
          y: lineY,
          size: 7.2,
          font: fonts.medium,
          color: PDF_COLORS.tealDark,
        }
      );
    }

    drawRightAlignedText(page, `$${formatNumberVe(item.priceDivisas)}`, {
      rightX: TABLE_COLS.unitDivRightX,
      y: firstLineY,
      font: fonts.regular,
      size: 8.1,
      color: PDF_COLORS.textSecondary,
    });
    drawRightAlignedText(page, `$${formatNumberVe(item.priceReferencial)}`, {
      rightX: TABLE_COLS.unitRefRightX,
      y: firstLineY,
      font: fonts.regular,
      size: 8.1,
      color: PDF_COLORS.textSecondary,
    });
    drawRightAlignedText(page, `$${formatNumberVe(item.totalDivisas)}`, {
      rightX: TABLE_COLS.totalDivRightX,
      y: firstLineY,
      font: fonts.semiBold,
      size: 8.3,
      color: PDF_COLORS.green,
    });
    drawRightAlignedText(page, `$${formatNumberVe(item.totalRef)}`, {
      rightX: TABLE_COLS.totalRefRightX,
      y: firstLineY,
      font: fonts.semiBold,
      size: 8.3,
      color: PDF_COLORS.tealDark,
    });

    cursorY = rowBottomY;
  });

  // Resumen premium de totales (alineado a la derecha, tipográfico, sin cajas anidadas)
  const hasGlobalDiscount = quote.discountTotalRef > 0;
  const hasForaneoTotal =
    quote.totalRefForaneo != null && quote.totalBsForaneo != null;
  const foraneoItems = quote.items.filter((i) => i.totalRefForaneo != null);
  let partialForaneoRef: number | null = null;
  let partialForaneoBs: number | null = null;
  if (!hasForaneoTotal && foraneoItems.length > 0 && quote.bcvRate > 0) {
    const refCents = foraneoItems.reduce(
      (acc, i) => acc + parseCents(i.totalRefForaneo!.toFixed(2)),
      0n
    );
    const bsCents = convertRefCentsToBsCents(refCents, parseRate(quote.bcvRate));
    partialForaneoRef = Number(refCents) / 100;
    partialForaneoBs = Number(bsCents) / 100;
  }
  const hasAnyForaneoSummary = hasForaneoTotal || partialForaneoBs !== null;
  const totalsNeedHeight =
    (hasGlobalDiscount ? 96 : 78) + (hasAnyForaneoSummary ? 34 : 0);
  if (cursorY - totalsNeedHeight - 16 < PDF_LETTER.marginBottom) {
    page = pdfDoc.addPage([PDF_LETTER.width, PDF_LETTER.height]);
    cursorY = drawCompanyDocumentHeader(page, {
      company,
      logo,
      fonts,
      compact: true,
      compactRightLabel: `COTIZACIÓN ${quote.quoteNumber}`,
    });
  }

  cursorY -= 16;
  const summaryW = 290;
  const summaryX = rightEdge - summaryW;

  // Línea superior editorial sobre el bloque de totales
  page.drawLine({
    start: { x: summaryX, y: cursorY },
    end: { x: rightEdge, y: cursorY },
    thickness: 1.2,
    color: PDF_COLORS.tealDark,
  });

  let tY = cursorY - 16;

  if (hasGlobalDiscount) {
    const globalDiscountDivisas = Math.max(
      0,
      Math.round(
        (quote.items.reduce((sum, item) => sum + item.totalDivisas, 0) -
          quote.totalDivisas) *
          100
      ) / 100
    );
    page.drawText("Descuento global aplicado", {
      x: summaryX,
      y: tY,
      size: 8.4,
      font: fonts.medium,
      color: PDF_COLORS.warnText,
    });
    drawRightAlignedText(
      page,
      `${globalDiscountDivisas > 0 ? `-$${formatNumberVe(globalDiscountDivisas)} efec. / ` : ""}-$${formatNumberVe(quote.discountTotalRef)} ref.`,
      {
        rightX: rightEdge,
        y: tY,
        font: fonts.semiBold,
        size: 8.6,
        color: PDF_COLORS.warnText,
      }
    );
    tY -= 14;
    page.drawLine({
      start: { x: summaryX, y: tY + 6 },
      end: { x: rightEdge, y: tY + 6 },
      thickness: 0.5,
      color: PDF_COLORS.border,
    });
    tY -= 8;
  }

  // Total en efectivo $
  page.drawText("Total pagando en efectivo $", {
    x: summaryX,
    y: tY,
    size: 9.2,
    font: fonts.medium,
    color: PDF_COLORS.textSecondary,
  });
  drawRightAlignedText(page, `$${formatNumberVe(quote.totalDivisas)}`, {
    rightX: rightEdge,
    y: tY - 2,
    font: fonts.bold,
    size: 16,
    color: PDF_COLORS.green,
  });

  tY -= 14;
  page.drawLine({
    start: { x: summaryX, y: tY },
    end: { x: rightEdge, y: tY },
    thickness: 0.5,
    color: PDF_COLORS.border,
  });
  tY -= 18;

  // Total en Bolívares Bs
  page.drawText("Total pagando en Bs.", {
    x: summaryX,
    y: tY + 4,
    size: 9.2,
    font: fonts.medium,
    color: PDF_COLORS.textSecondary,
  });
  page.drawText(
    safePdfText(`Ref. $${formatNumberVe(quote.totalRef)} · Tasa ${bcvRateFormatted}`, fonts.regular),
    {
      x: summaryX,
      y: tY - 7,
      size: 7.4,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    }
  );
  drawRightAlignedText(page, `${formatNumberVe(quote.totalBs)} Bs.`, {
    rightX: rightEdge,
    y: tY - 1,
    font: fonts.bold,
    size: 15.5,
    color: PDF_COLORS.tealDark,
  });

  if (hasAnyForaneoSummary) {
    const displayRef = hasForaneoTotal ? quote.totalRefForaneo! : partialForaneoRef!;
    const displayBs = hasForaneoTotal ? quote.totalBsForaneo! : partialForaneoBs!;
    const titleLabel = hasForaneoTotal
      ? "Total en Bs. (Foráneo)"
      : `Bs. Foráneo (${foraneoItems.length}/${quote.items.length} prod.)`;

    tY -= 16;
    page.drawLine({
      start: { x: summaryX, y: tY },
      end: { x: rightEdge, y: tY },
      thickness: 0.5,
      color: PDF_COLORS.border,
    });
    tY -= 18;

    page.drawText(safePdfText(titleLabel, fonts.medium), {
      x: summaryX,
      y: tY + 4,
      size: 9.2,
      font: fonts.medium,
      color: PDF_COLORS.textSecondary,
    });
    page.drawText(
      safePdfText(
        `Ref. Foráneo $${formatNumberVe(displayRef)} · Tasa ${bcvRateFormatted}`,
        fonts.regular
      ),
      {
        x: summaryX,
        y: tY - 7,
        size: 7.4,
        font: fonts.regular,
        color: PDF_COLORS.textSecondary,
      }
    );
    drawRightAlignedText(page, `${formatNumberVe(displayBs)} Bs.`, {
      rightX: rightEdge,
      y: tY - 1,
      font: fonts.bold,
      size: 15.5,
      color: PDF_COLORS.tealDark,
    });
  }

  drawPageFooters(pdfDoc, {
    company,
    fonts,
    documentLabel: quote.quoteNumber,
  });

  return pdfDoc.save();
}
