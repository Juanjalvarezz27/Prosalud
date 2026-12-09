import { degrees, rgb, type PDFDocument, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import type { CompanySettingsData } from "../company/validation.ts";
import type { PdfFontSet } from "./assets.ts";

// Tamaño Carta US Letter en puntos (8.5" × 11")
export const PDF_LETTER = {
  width: 612,
  height: 792,
  marginX: 38,
  marginTop: 34,
  marginBottom: 46,
  contentWidth: 612 - 76, // 536 pt
} as const;

export const PDF_COLORS = {
  tealDark: rgb(12 / 255, 88 / 255, 99 / 255),
  teal: rgb(15 / 255, 118 / 255, 110 / 255),
  tealSoft: rgb(236 / 255, 248 / 255, 247 / 255),
  tealBorder: rgb(184 / 255, 224 / 255, 220 / 255),
  green: rgb(21 / 255, 128 / 255, 61 / 255),
  greenBrand: rgb(34 / 255, 197 / 255, 94 / 255),
  greenSoft: rgb(238 / 255, 251 / 255, 243 / 255),
  greenBorder: rgb(187 / 255, 247 / 255, 208 / 255),
  text: rgb(15 / 255, 29 / 255, 36 / 255),
  textSecondary: rgb(75 / 255, 94 / 255, 104 / 255),
  surfaceSubtle: rgb(246 / 255, 249 / 255, 249 / 255),
  surfaceStripe: rgb(249 / 255, 251 / 255, 251 / 255),
  border: rgb(222 / 255, 231 / 255, 232 / 255),
  warnText: rgb(180 / 255, 83 / 255, 9 / 255),
  warnSoft: rgb(255 / 255, 247 / 255, 237 / 255),
  warnBorder: rgb(253 / 255, 214 / 255, 170 / 255),
  dangerText: rgb(185 / 255, 28 / 255, 28 / 255),
  white: rgb(1, 1, 1),
} as const;

// Filtra caracteres no codificables (p. ej. emojis) para evitar errores al generar el PDF
export function safePdfText(raw: string, font: PDFFont): string {
  const cleaned = raw.replace(/\r?\n|\t/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  try {
    font.encodeText(cleaned);
    return cleaned;
  } catch {
    let out = "";
    for (const ch of cleaned) {
      try {
        font.encodeText(ch);
        out += ch;
      } catch {
        out += " ";
      }
    }
    return out.replace(/\s+/g, " ").trim();
  }
}

export function wrapText(
  rawText: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const text = safePdfText(rawText, font);
  if (!text) return [];

  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      current = "";
    }

    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
    } else {
      let slice = "";
      for (const ch of word) {
        const nextSlice = slice + ch;
        if (font.widthOfTextAtSize(nextSlice, size) <= maxWidth) {
          slice = nextSlice;
        } else {
          if (slice) lines.push(slice);
          slice = ch;
        }
      }
      current = slice;
    }
  }

  if (current) lines.push(current);
  return lines;
}

// Trunca texto a un ancho máximo en puntos PDF agregando elipsis si desborda
export function truncateTextToWidth(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string {
  const safe = safePdfText(text, font).trim();
  if (!safe || maxWidth <= 0) return "";
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;

  const ellipsis = "…";
  const ellipsisW = font.widthOfTextAtSize(ellipsis, size);
  let out = "";
  for (const ch of safe) {
    const next = out + ch;
    if (font.widthOfTextAtSize(next, size) + ellipsisW > maxWidth) {
      break;
    }
    out = next;
  }
  return out ? `${out}${ellipsis}` : ellipsis;
}

export function drawRightAlignedText(
  page: PDFPage,
  text: string,
  {
    rightX,
    y,
    font,
    size,
    color = PDF_COLORS.text,
  }: {
    rightX: number;
    y: number;
    font: PDFFont;
    size: number;
    color?: ReturnType<typeof rgb>;
  }
) {
  const safe = safePdfText(text, font);
  const w = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: rightX - w,
    y,
    size,
    font,
    color,
  });
}

// Encabezado limpio: logo a la izquierda y datos fiscales de la empresa alineados a la derecha
export function drawCompanyDocumentHeader(
  page: PDFPage,
  {
    company,
    logo,
    fonts,
    compact = false,
    compactRightLabel,
  }: {
    company: CompanySettingsData;
    logo: PDFImage | null;
    fonts: PdfFontSet;
    compact?: boolean;
    compactRightLabel?: string;
  }
): number {
  const topY = PDF_LETTER.height - PDF_LETTER.marginTop;
  const rightEdge = PDF_LETTER.width - PDF_LETTER.marginX;

  // Franja superior bicolor sutil de identidad ProSalud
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

  // Logo a la izquierda
  const logoMaxW = compact ? 102 : 148;
  const logoMaxH = compact ? 34 : 50;
  let logoBottomY = topY - logoMaxH;
  let logoRightX = PDF_LETTER.marginX;

  if (logo) {
    const dims = logo.scaleToFit(logoMaxW, logoMaxH);
    const logoY = topY - dims.height - 2;
    page.drawImage(logo, {
      x: PDF_LETTER.marginX,
      y: logoY,
      width: dims.width,
      height: dims.height,
    });
    logoBottomY = logoY;
    logoRightX = PDF_LETTER.marginX + dims.width + 20;
  }

  // Datos de empresa alineados a la derecha
  const infoMaxW = rightEdge - logoRightX;
  let cursorY = topY - 10;

  if (compact) {
    drawRightAlignedText(
      page,
      truncateTextToWidth(company.businessName, fonts.bold, 9.5, infoMaxW),
      {
        rightX: rightEdge,
        y: cursorY,
        font: fonts.bold,
        size: 9.5,
        color: PDF_COLORS.text,
      }
    );
    cursorY -= 12;
    if (compactRightLabel) {
      drawRightAlignedText(
        page,
        truncateTextToWidth(compactRightLabel, fonts.semiBold, 8.5, infoMaxW),
        {
          rightX: rightEdge,
          y: cursorY,
          font: fonts.semiBold,
          size: 8.5,
          color: PDF_COLORS.tealDark,
        }
      );
      cursorY -= 11;
    }
  } else {
    const nameLines = wrapText(company.businessName, fonts.bold, 11, infoMaxW);
    for (const line of nameLines.slice(0, 2)) {
      drawRightAlignedText(page, line, {
        rightX: rightEdge,
        y: cursorY,
        font: fonts.bold,
        size: 11,
        color: PDF_COLORS.text,
      });
      cursorY -= 13;
    }

    drawRightAlignedText(page, `RIF: ${company.rif}`, {
      rightX: rightEdge,
      y: cursorY,
      font: fonts.semiBold,
      size: 8.4,
      color: PDF_COLORS.tealDark,
    });
    cursorY -= 11.5;

    const addressLines = wrapText(company.address, fonts.regular, 7.6, infoMaxW);
    for (const line of addressLines.slice(0, 3)) {
      drawRightAlignedText(page, line, {
        rightX: rightEdge,
        y: cursorY,
        font: fonts.regular,
        size: 7.6,
        color: PDF_COLORS.textSecondary,
      });
      cursorY -= 10;
    }

    if (company.phones) {
      drawRightAlignedText(page, `Tel.: ${company.phones}`, {
        rightX: rightEdge,
        y: cursorY,
        font: fonts.medium,
        size: 7.8,
        color: PDF_COLORS.textSecondary,
      });
      cursorY -= 10;
    }
  }

  const headerBottomY = Math.min(logoBottomY, cursorY + 4) - 10;
  page.drawLine({
    start: { x: PDF_LETTER.marginX, y: headerBottomY },
    end: { x: rightEdge, y: headerBottomY },
    thickness: 0.9,
    color: PDF_COLORS.border,
  });

  return headerBottomY - 14;
}

export function drawPageFooters(
  pdfDoc: PDFDocument,
  {
    company,
    fonts,
    documentLabel,
  }: {
    company: CompanySettingsData;
    fonts: PdfFontSet;
    documentLabel: string;
  }
) {
  const pages = pdfDoc.getPages();
  const total = pages.length;

  pages.forEach((page, index) => {
    const lineY = 34;
    page.drawLine({
      start: { x: PDF_LETTER.marginX, y: lineY },
      end: { x: PDF_LETTER.width - PDF_LETTER.marginX, y: lineY },
      thickness: 0.6,
      color: PDF_COLORS.border,
    });

    const rightFooter = `${documentLabel} · Página ${index + 1} de ${total}`;
    const safeRightFooter = safePdfText(rightFooter, fonts.medium);
    const rightFooterW = fonts.medium.widthOfTextAtSize(safeRightFooter, 7.2);
    const leftMaxW = Math.max(40, PDF_LETTER.contentWidth - rightFooterW - 12);

    const leftFooter = [company.businessName, `RIF ${company.rif}`, company.phones]
      .filter(Boolean)
      .join(" · ");
    page.drawText(truncateTextToWidth(leftFooter, fonts.regular, 7.2, leftMaxW), {
      x: PDF_LETTER.marginX,
      y: 22,
      size: 7.2,
      font: fonts.regular,
      color: PDF_COLORS.textSecondary,
    });

    drawRightAlignedText(page, rightFooter, {
      rightX: PDF_LETTER.width - PDF_LETTER.marginX,
      y: 22,
      font: fonts.medium,
      size: 7.2,
      color: PDF_COLORS.textSecondary,
    });
  });
}

// Marca de agua discreta del logotipo en el centro de la página (8.3 / Anexo B.6)
export function drawLogoWatermark(page: PDFPage, logo: PDFImage | null) {
  if (!logo) return;
  const dims = logo.scaleToFit(270, 120);
  page.drawImage(logo, {
    x: (PDF_LETTER.width - dims.width) / 2,
    y: (PDF_LETTER.height - dims.height) / 2,
    width: dims.width,
    height: dims.height,
    opacity: 0.055,
  });
}

// Sello diagonal ANULADA para documentos anulados (8.3 / 8.4)
export function drawVoidedWatermark(page: PDFPage, fonts: PdfFontSet) {
  const label = "ANULADA";
  const fontSize = 68;
  const textW = fonts.bold.widthOfTextAtSize(label, fontSize);
  const angleRad = (32 * Math.PI) / 180;
  const cx = PDF_LETTER.width / 2;
  const cy = PDF_LETTER.height / 2;

  page.drawText(label, {
    x: cx - (textW / 2) * Math.cos(angleRad),
    y: cy - (textW / 2) * Math.sin(angleRad),
    size: fontSize,
    font: fonts.bold,
    color: PDF_COLORS.dangerText,
    opacity: 0.14,
    rotate: degrees(32),
  });
}
