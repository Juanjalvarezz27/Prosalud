import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument, PDFFont, PDFImage } from "pdf-lib";

export interface PdfFontSet {
  regular: PDFFont;
  medium: PDFFont;
  semiBold: PDFFont;
  bold: PDFFont;
}

interface RawFontBuffers {
  regular: Uint8Array;
  medium: Uint8Array;
  semiBold: Uint8Array;
  bold: Uint8Array;
}

let cachedFontsPromise: Promise<RawFontBuffers> | null = null;
let cachedDefaultLogoPromise: Promise<Uint8Array> | null = null;

async function loadRawFontBuffers(): Promise<RawFontBuffers> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = Promise.all([
      readFile(path.join(process.cwd(), "src", "lib", "pdf", "fonts", "Poppins-Regular.ttf")),
      readFile(path.join(process.cwd(), "src", "lib", "pdf", "fonts", "Poppins-Medium.ttf")),
      readFile(path.join(process.cwd(), "src", "lib", "pdf", "fonts", "Poppins-SemiBold.ttf")),
      readFile(path.join(process.cwd(), "src", "lib", "pdf", "fonts", "Poppins-Bold.ttf")),
    ])
      .then(([regular, medium, semiBold, bold]) => ({
        regular: new Uint8Array(regular),
        medium: new Uint8Array(medium),
        semiBold: new Uint8Array(semiBold),
        bold: new Uint8Array(bold),
      }))
      .catch((err) => {
        cachedFontsPromise = null;
        throw err;
      });
  }
  return cachedFontsPromise;
}

async function loadDefaultLogoBytes(): Promise<Uint8Array> {
  if (!cachedDefaultLogoPromise) {
    cachedDefaultLogoPromise = readFile(
      path.join(process.cwd(), "public", "logo.png")
    )
      .then((buf) => new Uint8Array(buf))
      .catch((err) => {
        cachedDefaultLogoPromise = null;
        throw err;
      });
  }
  return cachedDefaultLogoPromise;
}

// Registra Fontkit y embebe la familia Poppins en un documento PDF (8.2)
export async function loadPdfThemeFonts(pdfDoc: PDFDocument): Promise<PdfFontSet> {
  pdfDoc.registerFontkit(fontkit);
  const raw = await loadRawFontBuffers();

  const [regular, medium, semiBold, bold] = await Promise.all([
    pdfDoc.embedFont(raw.regular, { subset: true }),
    pdfDoc.embedFont(raw.medium, { subset: true }),
    pdfDoc.embedFont(raw.semiBold, { subset: true }),
    pdfDoc.embedFont(raw.bold, { subset: true }),
  ]);

  return { regular, medium, semiBold, bold };
}

// Embebe el logo configurado en Empresa o hace fallback al logo oficial ProSalud
export async function embedCompanyLogo(
  pdfDoc: PDFDocument,
  logoDataUrl: string | null
): Promise<PDFImage | null> {
  if (logoDataUrl) {
    const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i.exec(
      logoDataUrl.trim()
    );
    if (match) {
      try {
        const mimeSub = match[1].toLowerCase();
        const bytes = Uint8Array.from(Buffer.from(match[2], "base64"));
        return mimeSub === "png"
          ? await pdfDoc.embedPng(bytes)
          : await pdfDoc.embedJpg(bytes);
      } catch {
        // Fallback al logotipo oficial si el archivo cargado está dañado
      }
    }
  }

  try {
    const fallbackBytes = await loadDefaultLogoBytes();
    return await pdfDoc.embedPng(fallbackBytes);
  } catch {
    return null;
  }
}
