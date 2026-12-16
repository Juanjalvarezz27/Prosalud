import { PDFDocument } from "pdf-lib";
import type { PaymentMethodType } from "../../generated/prisma/client.js";
import { formatPhoneDisplay } from "../clients/normalize.ts";
import type { CompanySettingsData } from "../company/validation.ts";
import {
  formatDateTimeVe,
  formatDateVe,
  getCaracasDayStartUtc,
} from "../dates.ts";
import type { DeliveryNoteDetail } from "../delivery-notes/queries.ts";
import { formatNumberVe } from "../format.ts";
import { convertRefCentsToBsCents, parseCents, parseRate } from "../money.ts";
import { embedCompanyLogo, loadPdfThemeFonts } from "./assets.ts";
import {
  drawCompanyDocumentHeader,
  drawLogoWatermark,
  drawPageFooters,
  drawRightAlignedText,
  drawVoidedWatermark,
  PDF_COLORS,
  PDF_LETTER,
  safePdfText,
  truncateTextToWidth,
  wrapText,
} from "./layout.ts";

const PAYMENT_METHOD_LABEL: Record<PaymentMethodType, string> = {
  CASH_USD: "Efectivo $",
  TRANSFER_BS: "Transferencia Bs.",
  MOBILE_PAYMENT_BS: "Pago Móvil Bs.",
};

const TABLE_COLS = {
  qtyX: PDF_LETTER.marginX + 6,
  descX: PDF_LETTER.marginX + 44,
  descMaxW: 212,
  unitDivRightX: PDF_LETTER.marginX + 330,
  unitRefRightX: PDF_LETTER.marginX + 396,
  totalDivRightX: PDF_LETTER.marginX + 466,
  totalRefRightX: PDF_LETTER.width - PDF_LETTER.marginX - 8,
} as const;

const PAID_TABLE_COLS = {
  qtyX: PDF_LETTER.marginX + 6,
  descX: PDF_LETTER.marginX + 44,
  descMaxW: 256,
  tierRightX: PDF_LETTER.marginX + 402,
  paidRightX: PDF_LETTER.width - PDF_LETTER.marginX - 8,
} as const;

function drawItemsTableHeader(
  page: ReturnType<PDFDocument["addPage"]>,
  topY: number,
  fonts: Awaited<ReturnType<typeof loadPdfThemeFonts>>,
  paidReceiptMode = false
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

  if (paidReceiptMode) {
    drawRightAlignedText(page, "Tarifa", {
      rightX: PAID_TABLE_COLS.tierRightX,
      y: textY,
      font: fonts.semiBold,
      size: 8,
      color: PDF_COLORS.white,
    });
    drawRightAlignedText(page, "Monto pagado", {
      rightX: PAID_TABLE_COLS.paidRightX,
      y: textY,
      font: fonts.semiBold,
      size: 8,
      color: PDF_COLORS.white,
    });
  } else {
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
  }

  return barY;
}

function getStatusLine(note: DeliveryNoteDetail, dueDateStr: string) {
  if (note.status === "VOIDED") {
    return { text: "ANULADA", color: PDF_COLORS.dangerText };
  }
  if (note.status === "PAID") {
    return {
      text:
        note.paymentTerm === "CONTADO"
          ? "Contado · Pagada"
          : "Crédito · Pagada",
      color: PDF_COLORS.green,
    };
  }
  if (note.status === "OVERDUE") {
    return {
      text: `Crédito (10 días) · Vencida el ${dueDateStr}`,
      color: PDF_COLORS.dangerText,
    };
  }
  return {
    text: `Crédito (10 días) · Vence el ${dueDateStr}`,
    color: PDF_COLORS.warnText,
  };
}

// Genera el PDF oficial de la nota de entrega en tamaño carta con marca de agua y valores congelados (8.3 / Anexo B.6)
export async function buildDeliveryNotePdf(
  note: DeliveryNoteDetail,
  company: CompanySettingsData
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Nota de Entrega N° ${note.noteNumber} - ${company.businessName}`);
  pdfDoc.setAuthor(company.businessName);
  pdfDoc.setSubject(`Nota de Entrega N° ${note.noteNumber}`);

  const [fonts, logo] = await Promise.all([
    loadPdfThemeFonts(pdfDoc),
    embedCompanyLogo(pdfDoc, company.logoDataUrl),
  ]);

  const issuedAtStr = formatDateTimeVe(note.issuedAt);
  const dueDateStr = formatDateVe(getCaracasDayStartUtc(note.dueDate));
  const bcvRateDateStr = formatDateVe(getCaracasDayStartUtc(note.bcvRateDate));
  const bcvRateFormatted = `${formatNumberVe(note.bcvRate, 2)} Bs/$`;
  const rightEdge = PDF_LETTER.width - PDF_LETTER.marginX;
  const statusInfo = getStatusLine(note, dueDateStr);
  const isPaidReceipt = note.status === "PAID" && Boolean(note.paidBreakdown);
  const usePaidReceiptTable =
    isPaidReceipt &&
    note.items.length > 0 &&
    note.items.every((item) => Boolean(item.paymentSummary));

  const addFreshPage = (compact: boolean) => {
    const p = pdfDoc.addPage([PDF_LETTER.width, PDF_LETTER.height]);
    drawLogoWatermark(p, logo);
    const nextY = drawCompanyDocumentHeader(p, {
      company,
      logo,
      fonts,
      compact,
      compactRightLabel: compact ? `NOTA DE ENTREGA N° ${note.noteNumber}` : undefined,
    });
    return { p, nextY };
  };

  let { p: page, nextY: cursorY } = addFreshPage(false);

  // Banda editorial superior: Título y número de nota a la izquierda, metadatos a la derecha
  const titleTopY = cursorY;
  page.drawText("NOTA DE ENTREGA", {
    x: PDF_LETTER.marginX,
    y: titleTopY - 2,
    size: 8.5,
    font: fonts.semiBold,
    color: PDF_COLORS.teal,
  });
  page.drawText(safePdfText(`N° ${note.noteNumber}`, fonts.bold), {
    x: PDF_LETTER.marginX,
    y: titleTopY - 23,
    size: 20,
    font: fonts.bold,
    color: PDF_COLORS.tealDark,
  });

  page.drawText(safePdfText(statusInfo.text, fonts.semiBold), {
    x: PDF_LETTER.marginX,
    y: titleTopY - 38,
    size: 8.4,
    font: fonts.semiBold,
    color: statusInfo.color,
  });

  const metaRightRows = [
    { label: "Emitida", value: issuedAtStr },
    { label: "Tasa BCV", value: `${bcvRateFormatted} (${bcvRateDateStr})` },
    {
      label: "Condición",
      value:
        note.paymentTerm === "CONTADO"
          ? "Contado"
          : `Crédito · Vence ${dueDateStr}`,
    },
    { label: "Elaboró", value: note.creatorName },
  ];
  if (note.quoteNumber) {
    metaRightRows.push({ label: "Origen", value: note.quoteNumber });
  }

  let metaY = titleTopY - 3;
  for (const row of metaRightRows) {
    const labelStr = `${row.label}: `;
    const valueStr = safePdfText(row.value, fonts.semiBold);
    const valueW = fonts.semiBold.widthOfTextAtSize(valueStr, 8.1);
    const labelW = fonts.regular.widthOfTextAtSize(labelStr, 8.1);

    page.drawText(labelStr, {
      x: rightEdge - valueW - labelW,
      y: metaY,
      size: 8.1,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    page.drawText(valueStr, {
      x: rightEdge - valueW,
      y: metaY,
      size: 8.1,
      font: fonts.semiBold,
      color: PDF_COLORS.text,
    });
    metaY -= 13;
  }

  // Aviso de anulación si aplica (8.3 / 8.4)
  cursorY = Math.min(titleTopY - 46, metaY) - 8;
  if (note.status === "VOIDED") {
    const voidMsg = `Documento ANULADO${
      note.voidReason ? ` · Motivo: ${note.voidReason}` : ""
    }${note.voidedByName ? ` (${note.voidedByName})` : ""}`;
    const voidLines = wrapText(voidMsg, fonts.medium, 8, PDF_LETTER.contentWidth - 24).slice(
      0,
      2
    );
    const voidH = 14 + voidLines.length * 10.5;
    const voidY = cursorY - voidH;

    page.drawRectangle({
      x: PDF_LETTER.marginX,
      y: voidY,
      width: PDF_LETTER.contentWidth,
      height: voidH,
      color: rgbSafeDangerBg(),
    });
    page.drawRectangle({
      x: PDF_LETTER.marginX,
      y: voidY,
      width: 3,
      height: voidH,
      color: PDF_COLORS.dangerText,
    });

    let vY = cursorY - 13;
    for (const line of voidLines) {
      page.drawText(line, {
        x: PDF_LETTER.marginX + 12,
        y: vY,
        size: 8,
        font: fonts.semiBold,
        color: PDF_COLORS.dangerText,
      });
      vY -= 10.5;
    }
    cursorY = voidY - 10;
  }

  // Franja de cliente minimalista
  const clientNameLines = wrapText(
    note.clientName,
    fonts.bold,
    10,
    PDF_LETTER.contentWidth - 28
  ).slice(0, 2);
  const clientAddressLines = note.clientAddress
    ? wrapText(note.clientAddress, fonts.regular, 8, PDF_LETTER.contentWidth - 28).slice(0, 2)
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

  const clientMetaParts: string[] = [`RIF: ${note.clientRif ?? "No indicado"}`];
  if (note.clientPhone) {
    clientMetaParts.push(`Tel.: ${formatPhoneDisplay(note.clientPhone)}`);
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
  cursorY = drawItemsTableHeader(page, cursorY, fonts, usePaidReceiptTable);

  const ensureSpace = (neededHeight: number, withTableHeader = false) => {
    if (cursorY - neededHeight >= PDF_LETTER.marginBottom + 10) return;
    const added = addFreshPage(true);
    page = added.p;
    cursorY = withTableHeader
      ? drawItemsTableHeader(page, added.nextY, fonts, usePaidReceiptTable)
      : added.nextY;
  };

  // Filas de productos
  note.items.forEach((item, index) => {
    const descMaxW = usePaidReceiptTable
      ? PAID_TABLE_COLS.descMaxW
      : TABLE_COLS.descMaxW;
    const descLines = wrapText(item.description, fonts.medium, 8.3, descMaxW);
    const hasDiscount = item.discountLineRef > 0;
    const paidSummary = usePaidReceiptTable ? item.paymentSummary ?? null : null;
    const hasForaneoItem =
      !usePaidReceiptTable &&
      item.priceReferencialForaneo != null &&
      item.totalRefForaneo != null;
    const extraMetaLines =
      (hasDiscount ? 1 : 0) + (hasForaneoItem ? 1 : 0);
    const rowHeight = Math.max(
      23,
      descLines.length * 10.5 + extraMetaLines * 10.5 + 11
    );

    ensureSpace(rowHeight, true);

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

    if (usePaidReceiptTable && paidSummary) {
      const tierLabel =
        paidSummary.mode === "CASH_USD"
          ? "Efectivo $"
          : paidSummary.mode === "MIXED"
            ? "Pago mixto"
            : "Bolívares";
      const paidAmountLabel =
        paidSummary.mode === "CASH_USD"
          ? `$${formatNumberVe(paidSummary.cashUsdPaid)}`
          : paidSummary.mode === "MIXED"
            ? `$${formatNumberVe(paidSummary.cashUsdPaid)} + ${
                paidSummary.bsPaid > 0
                  ? `${formatNumberVe(paidSummary.bsPaid)} Bs.`
                  : "Bs."
              }`
            : paidSummary.bsPaid > 0
              ? `${formatNumberVe(paidSummary.bsPaid)} Bs.`
              : paidSummary.mode === "BS_FORANEO" && item.totalRefForaneo != null
                ? `$${formatNumberVe(item.totalRefForaneo)} ref.`
                : `$${formatNumberVe(item.totalRef)} ref.`;

      drawRightAlignedText(page, safePdfText(tierLabel, fonts.medium), {
        rightX: PAID_TABLE_COLS.tierRightX,
        y: firstLineY,
        font: fonts.medium,
        size: 8.1,
        color:
          paidSummary.mode === "CASH_USD"
            ? PDF_COLORS.green
            : PDF_COLORS.textSecondary,
      });
      drawRightAlignedText(page, safePdfText(paidAmountLabel, fonts.semiBold), {
        rightX: PAID_TABLE_COLS.paidRightX,
        y: firstLineY,
        font: fonts.semiBold,
        size: 8.3,
        color:
          paidSummary.mode === "CASH_USD"
            ? PDF_COLORS.green
            : PDF_COLORS.tealDark,
      });
    } else {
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
    }

    cursorY = rowBottomY;
  });

  // Totales: recibo real si está pagada, o totales originales congelados si está abierta/anulada
  const hasGlobalDiscount = note.discountTotalRef > 0;
  const hasForaneoTotal =
    note.totalRefForaneo != null && note.totalBsForaneo != null;
  const foraneoItems = note.items.filter((i) => i.totalRefForaneo != null);
  let partialForaneoRef: number | null = null;
  let partialForaneoBs: number | null = null;
  if (!hasForaneoTotal && foraneoItems.length > 0 && note.bcvRate > 0) {
    const refCents = foraneoItems.reduce(
      (acc, i) => acc + parseCents(i.totalRefForaneo!.toFixed(2)),
      0n
    );
    const bsCents = convertRefCentsToBsCents(refCents, parseRate(note.bcvRate));
    partialForaneoRef = Number(refCents) / 100;
    partialForaneoBs = Number(bsCents) / 100;
  }
  const hasAnyForaneoSummary = hasForaneoTotal || partialForaneoBs !== null;
  const totalsNeedHeight = isPaidReceipt
    ? note.paidBreakdown?.mode === "MIXED"
      ? 92
      : 60
    : (hasGlobalDiscount ? 96 : 78) + (hasAnyForaneoSummary ? 34 : 0);
  ensureSpace(totalsNeedHeight + 20, false);

  cursorY -= 16;
  const summaryW = 290;
  const summaryX = rightEdge - summaryW;

  page.drawLine({
    start: { x: summaryX, y: cursorY },
    end: { x: rightEdge, y: cursorY },
    thickness: 1.2,
    color: PDF_COLORS.tealDark,
  });

  let tY = cursorY - 16;

  if (isPaidReceipt && note.paidBreakdown) {
    if (note.paidBreakdown.mode === "CASH_USD") {
      page.drawText("Total cancelado (Efectivo $)", {
        x: summaryX,
        y: tY + 4,
        size: 9.2,
        font: fonts.medium,
        color: PDF_COLORS.textSecondary,
      });
      page.drawText(
        safePdfText(`Tasa BCV pago ${bcvRateFormatted} (${bcvRateDateStr})`, fonts.regular),
        {
          x: summaryX,
          y: tY - 7,
          size: 7.4,
          font: fonts.regular,
          color: PDF_COLORS.textSecondary,
        }
      );
      drawRightAlignedText(page, `$${formatNumberVe(note.paidBreakdown.totalCashUsd)}`, {
        rightX: rightEdge,
        y: tY - 1,
        font: fonts.bold,
        size: 16,
        color: PDF_COLORS.green,
      });
    } else if (note.paidBreakdown.mode === "BS") {
      page.drawText("Total cancelado (Bolívares)", {
        x: summaryX,
        y: tY + 4,
        size: 9.2,
        font: fonts.medium,
        color: PDF_COLORS.textSecondary,
      });
      page.drawText(
        safePdfText(`Tasa BCV pago ${bcvRateFormatted} (${bcvRateDateStr})`, fonts.regular),
        {
          x: summaryX,
          y: tY - 7,
          size: 7.4,
          font: fonts.regular,
          color: PDF_COLORS.textSecondary,
        }
      );
      drawRightAlignedText(page, `${formatNumberVe(note.paidBreakdown.totalBs)} Bs.`, {
        rightX: rightEdge,
        y: tY - 1,
        font: fonts.bold,
        size: 15.5,
        color: PDF_COLORS.tealDark,
      });
    } else {
      page.drawText("Cancelado en efectivo $", {
        x: summaryX,
        y: tY,
        size: 9.2,
        font: fonts.medium,
        color: PDF_COLORS.textSecondary,
      });
      drawRightAlignedText(page, `$${formatNumberVe(note.paidBreakdown.totalCashUsd)}`, {
        rightX: rightEdge,
        y: tY - 2,
        font: fonts.bold,
        size: 15.5,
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

      page.drawText("Cancelado en Bolívares", {
        x: summaryX,
        y: tY + 4,
        size: 9.2,
        font: fonts.medium,
        color: PDF_COLORS.textSecondary,
      });
      page.drawText(
        safePdfText(`Tasa BCV pago ${bcvRateFormatted} (${bcvRateDateStr})`, fonts.regular),
        {
          x: summaryX,
          y: tY - 7,
          size: 7.4,
          font: fonts.regular,
          color: PDF_COLORS.textSecondary,
        }
      );
      drawRightAlignedText(page, `${formatNumberVe(note.paidBreakdown.totalBs)} Bs.`, {
        rightX: rightEdge,
        y: tY - 1,
        font: fonts.bold,
        size: 15.5,
        color: PDF_COLORS.tealDark,
      });
    }
  } else {
    if (hasGlobalDiscount) {
      const globalDiscountDivisas = Math.max(
        0,
        Math.round(
          (note.items.reduce((sum, item) => sum + item.totalDivisas, 0) -
            note.totalDivisas) *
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
        `${globalDiscountDivisas > 0 ? `-$${formatNumberVe(globalDiscountDivisas)} efec. / ` : ""}-$${formatNumberVe(note.discountTotalRef)} ref.`,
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

    page.drawText("Total en efectivo $", {
      x: summaryX,
      y: tY,
      size: 9.2,
      font: fonts.medium,
      color: PDF_COLORS.textSecondary,
    });
    drawRightAlignedText(page, `$${formatNumberVe(note.totalDivisas)}`, {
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

    page.drawText("Total en Bs. (ref. × tasa)", {
      x: summaryX,
      y: tY + 4,
      size: 9.2,
      font: fonts.medium,
      color: PDF_COLORS.textSecondary,
    });
    page.drawText(
      safePdfText(`Ref. $${formatNumberVe(note.totalRef)} · Tasa ${bcvRateFormatted}`, fonts.regular),
      {
        x: summaryX,
        y: tY - 7,
        size: 7.4,
        font: fonts.regular,
        color: PDF_COLORS.textSecondary,
      }
    );
    drawRightAlignedText(page, `${formatNumberVe(note.totalBs)} Bs.`, {
      rightX: rightEdge,
      y: tY - 1,
      font: fonts.bold,
      size: 15.5,
      color: PDF_COLORS.tealDark,
    });

    if (hasAnyForaneoSummary) {
      const displayRef = hasForaneoTotal ? note.totalRefForaneo! : partialForaneoRef!;
      const displayBs = hasForaneoTotal ? note.totalBsForaneo! : partialForaneoBs!;
      const titleLabel = hasForaneoTotal
        ? "Total en Bs. (Foráneo)"
        : `Bs. Foráneo (${foraneoItems.length}/${note.items.length} prod.)`;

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
  }

  cursorY = tY - 22;

  // Observaciones de entrega si existen
  if (note.notes) {
    const obsLines = wrapText(note.notes, fonts.regular, 8, PDF_LETTER.contentWidth - 20).slice(
      0,
      4
    );
    const obsH = 20 + obsLines.length * 10.5;
    ensureSpace(obsH + 10, false);

    const obsY = cursorY - obsH;
    page.drawRectangle({
      x: PDF_LETTER.marginX,
      y: obsY,
      width: PDF_LETTER.contentWidth,
      height: obsH,
      color: PDF_COLORS.surfaceSubtle,
    });
    page.drawText("OBSERVACIONES", {
      x: PDF_LETTER.marginX + 10,
      y: cursorY - 12,
      size: 7.2,
      font: fonts.semiBold,
      color: PDF_COLORS.teal,
    });
    let oY = cursorY - 24;
    for (const line of obsLines) {
      page.drawText(line, {
        x: PDF_LETTER.marginX + 10,
        y: oY,
        size: 8,
        font: fonts.regular,
        color: PDF_COLORS.text,
      });
      oY -= 10.5;
    }
    cursorY = obsY - 14;
  }

  // Sección de pagos registrados + saldo pendiente / vencimiento (8.3 / Anexo B.6)
  ensureSpace(64, false);
  page.drawLine({
    start: { x: PDF_LETTER.marginX, y: cursorY },
    end: { x: rightEdge, y: cursorY },
    thickness: 0.8,
    color: PDF_COLORS.border,
  });
  cursorY -= 15;

  page.drawText(`PAGOS REGISTRADOS (${note.payments.length})`, {
    x: PDF_LETTER.marginX,
    y: cursorY,
    size: 8.2,
    font: fonts.semiBold,
    color: PDF_COLORS.tealDark,
  });
  cursorY -= 13;

  if (note.payments.length === 0) {
    page.drawText("Sin pagos o abonos registrados.", {
      x: PDF_LETTER.marginX,
      y: cursorY,
      size: 8,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });
    cursorY -= 16;
  } else {
    for (const payment of note.payments) {
      const methodsSummary = payment.methods
        .map((m) => {
          const valStr =
            m.method === "CASH_USD"
              ? `$${formatNumberVe(m.amount)}`
              : `${formatNumberVe(m.amount)} Bs.`;
          const refStr = m.reference ? ` (Ref: ${m.reference})` : "";
          return `${PAYMENT_METHOD_LABEL[m.method]}: ${valStr}${refStr}`;
        })
        .join(" · ");
      const methodLines = wrapText(methodsSummary, fonts.regular, 7.8, 370);
      const pHeight = 14 + methodLines.length * 10 + 8;

      ensureSpace(pHeight, false);

      const pBottom = cursorY - pHeight + 6;
      page.drawRectangle({
        x: PDF_LETTER.marginX,
        y: pBottom,
        width: PDF_LETTER.contentWidth,
        height: pHeight - 4,
        color: PDF_COLORS.surfaceSubtle,
      });

      const amountLabel = isPaidReceipt
        ? payment.totalCashUsd > 0 && payment.totalBs > 0
          ? `$${formatNumberVe(payment.totalCashUsd)} + ${formatNumberVe(payment.totalBs)} Bs.`
          : payment.totalCashUsd > 0
            ? `$${formatNumberVe(payment.totalCashUsd)}`
            : `${formatNumberVe(payment.totalBs)} Bs.`
        : `-$${formatNumberVe(payment.totalRefCanceled)} ref.`;
      const amountW = fonts.semiBold.widthOfTextAtSize(safePdfText(amountLabel, fonts.semiBold), 8.1);
      const headerMaxW = Math.max(60, PDF_LETTER.contentWidth - 20 - amountW - 12);
      const headerLine = `${formatDateTimeVe(payment.paidAt)} · Tasa ${formatNumberVe(payment.bcvRate, 2)} Bs/$ · ${payment.creatorName}`;
      page.drawText(truncateTextToWidth(headerLine, fonts.medium, 7.8, headerMaxW), {
        x: PDF_LETTER.marginX + 10,
        y: cursorY - 8,
        size: 7.8,
        font: fonts.medium,
        color: PDF_COLORS.text,
      });
      drawRightAlignedText(page, amountLabel, {
        rightX: rightEdge - 10,
        y: cursorY - 8,
        font: fonts.semiBold,
        size: 8.1,
        color: PDF_COLORS.green,
      });

      let mLineY = cursorY - 20;
      for (const mLine of methodLines) {
        page.drawText(mLine, {
          x: PDF_LETTER.marginX + 10,
          y: mLineY,
          size: 7.7,
          font: fonts.regular,
          color: PDF_COLORS.textSecondary,
        });
        mLineY -= 10;
      }

      cursorY = pBottom - 4;
    }
    cursorY -= 6;
  }

  // Resumen de saldo y vencimiento (si es crédito o si quedó saldada)
  if (note.status !== "VOIDED") {
    const balanceH = note.pendingRefBalance > 0 ? 44 : 28;
    ensureSpace(balanceH + 8, false);
    const balY = cursorY - balanceH;

    if (note.pendingRefBalance <= 0) {
      page.drawRectangle({
        x: PDF_LETTER.marginX,
        y: balY,
        width: PDF_LETTER.contentWidth,
        height: balanceH,
        color: PDF_COLORS.greenSoft,
      });
      page.drawRectangle({
        x: PDF_LETTER.marginX,
        y: balY,
        width: 3,
        height: balanceH,
        color: PDF_COLORS.green,
      });
      page.drawText("Nota saldada en su totalidad", {
        x: PDF_LETTER.marginX + 12,
        y: balY + 10,
        size: 8.6,
        font: fonts.semiBold,
        color: PDF_COLORS.green,
      });
      drawRightAlignedText(page, "Saldo pendiente: $0,00", {
        rightX: rightEdge - 12,
        y: balY + 10,
        font: fonts.bold,
        size: 9,
        color: PDF_COLORS.green,
      });
    } else {
      const isOverdue = note.status === "OVERDUE";
      const accentColor = isOverdue ? PDF_COLORS.dangerText : PDF_COLORS.warnText;
      page.drawRectangle({
        x: PDF_LETTER.marginX,
        y: balY,
        width: PDF_LETTER.contentWidth,
        height: balanceH,
        color: isOverdue ? rgbSafeDangerBg() : PDF_COLORS.warnSoft,
      });
      page.drawRectangle({
        x: PDF_LETTER.marginX,
        y: balY,
        width: 3,
        height: balanceH,
        color: accentColor,
      });

      page.drawText(
        isOverdue
          ? `CRÉDITO VENCIDO · Venció el ${dueDateStr}`
          : `CRÉDITO PENDIENTE · Vence el ${dueDateStr}`,
        {
          x: PDF_LETTER.marginX + 12,
          y: cursorY - 14,
          size: 8.4,
          font: fonts.bold,
          color: accentColor,
        }
      );
      page.drawText(
        safePdfText(
          `Saldo por cobrar: $${formatNumberVe(note.pendingDivisas)} efec. $  o  $${formatNumberVe(note.pendingRefBalance)} ref. (en Bs. a la tasa del día de pago)`,
          fonts.medium
        ),
        {
          x: PDF_LETTER.marginX + 12,
          y: cursorY - 29,
          size: 8,
          font: fonts.medium,
          color: PDF_COLORS.text,
        }
      );
    }
  }

  // Sello diagonal ANULADA sobre todas las páginas si está anulada
  if (note.status === "VOIDED") {
    for (const p of pdfDoc.getPages()) {
      drawVoidedWatermark(p, fonts);
    }
  }

  drawPageFooters(pdfDoc, {
    company,
    fonts,
    documentLabel: `Nota N° ${note.noteNumber}`,
  });

  return pdfDoc.save();
}

function rgbSafeDangerBg() {
  return {
    type: PDF_COLORS.warnSoft.type,
    red: 254 / 255,
    green: 242 / 255,
    blue: 242 / 255,
  };
}
