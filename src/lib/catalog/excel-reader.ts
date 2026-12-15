import readXlsxFile from "read-excel-file/node";
import { normalizeCatalogKey } from "./normalize.ts";

export const MAX_EXCEL_FILE_BYTES = 5 * 1024 * 1024; // 5 MB (R18)
export const MAX_EXCEL_ROWS = 5000; // 5.000 filas (R18)

export interface RawExcelProductRow {
  rowNumber: number;
  rawCategory: unknown;
  rawDescription: unknown;
  rawDivisas: unknown;
  rawReferencial: unknown;
  hasForaneoColumn?: boolean;
  rawForaneo?: unknown;
}

export interface ExcelReadResult {
  sheetName: string;
  totalDataRows: number;
  rows: RawExcelProductRow[];
}

export type ExcelReadResponse =
  | { ok: true; data: ExcelReadResult }
  | { ok: false; error: string; status: number };

interface SheetPayload {
  sheet: string;
  data: unknown[][];
}

interface ColumnMap {
  headerRowIndex: number;
  categoryCol: number;
  descriptionCol: number;
  divisasCol: number;
  referencialCol: number;
  foraneoCol: number;
}

function normalizeHeader(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return normalizeCatalogKey(String(cell))
    .replace(/[^a-z0-9/\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function matchColumnMap(rows: unknown[][]): ColumnMap | null {
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i += 1) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;

    let categoryCol = -1;
    let descriptionCol = -1;
    let divisasCol = -1;
    let referencialCol = -1;
    let foraneoCol = -1;

    row.forEach((cell, colIndex) => {
      const h = normalizeHeader(cell);
      if (!h) return;

      if (
        categoryCol === -1 &&
        (h === "categoria" ||
          h === "categoria / marca" ||
          h === "categoria/marca" ||
          h.startsWith("categoria"))
      ) {
        categoryCol = colIndex;
      } else if (
        descriptionCol === -1 &&
        (h === "descripcion" || h.startsWith("descripcion"))
      ) {
        descriptionCol = colIndex;
      } else if (
        divisasCol === -1 &&
        (h.includes("divisas") || h === "pvp divisas")
      ) {
        divisasCol = colIndex;
      } else if (foraneoCol === -1 && h.includes("foraneo")) {
        foraneoCol = colIndex;
      } else if (
        referencialCol === -1 &&
        (h.includes("pvp bs") || h.includes("referencial"))
      ) {
        referencialCol = colIndex;
      }
    });

    if (
      categoryCol !== -1 &&
      descriptionCol !== -1 &&
      divisasCol !== -1 &&
      referencialCol !== -1
    ) {
      return {
        headerRowIndex: i,
        categoryCol,
        descriptionCol,
        divisasCol,
        referencialCol,
        foraneoCol,
      };
    }
  }
  return null;
}

function isRowEmpty(row: unknown[]): boolean {
  return row.every(
    (cell) => cell === null || cell === undefined || String(cell).trim() === ""
  );
}

const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

export function isValidZipBuffer(buffer: Buffer): boolean {
  return buffer.length >= 4 && buffer.subarray(0, 4).equals(ZIP_MAGIC);
}

// Rechaza peticiones multipart sobredimensionadas antes de cargar formData en memoria
export function isMultipartPayloadTooLarge(request: Request): boolean {
  const raw = request.headers.get("content-length");
  if (!raw) return false;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > MAX_EXCEL_FILE_BYTES + 256 * 1024;
}

export function validateExcelFileMeta(file: {
  name?: string;
  size: number;
}): { ok: true } | { ok: false; error: string; status: number } {
  if (file.size <= 0) {
    return {
      ok: false,
      error: "El archivo seleccionado está vacío.",
      status: 400,
    };
  }
  if (file.size > MAX_EXCEL_FILE_BYTES) {
    return {
      ok: false,
      error: "El archivo supera el límite máximo de 5 MB permitido.",
      status: 413,
    };
  }
  if (file.name && !file.name.toLowerCase().endsWith(".xlsx")) {
    return {
      ok: false,
      error: "Formato inválido. Sube un archivo Excel con extensión .xlsx.",
      status: 400,
    };
  }
  return { ok: true };
}

// Lee y valida un buffer .xlsx con la estructura de Lista_de_Precios_Agosto_2026.xlsx (3.6 / R18)
export async function readProductsExcelBuffer(
  buffer: Buffer,
  fileName?: string
): Promise<ExcelReadResponse> {
  const metaCheck = validateExcelFileMeta({ name: fileName, size: buffer.length });
  if (!metaCheck.ok) {
    return metaCheck;
  }
  if (!isValidZipBuffer(buffer)) {
    return {
      ok: false,
      error: "El archivo no corresponde a un formato .xlsx válido.",
      status: 400,
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = await readXlsxFile(buffer);
  } catch {
    return {
      ok: false,
      error:
        "No se pudo leer el archivo Excel. Verifica que sea un .xlsx válido y no esté dañado.",
      status: 400,
    };
  }

  const sheets: SheetPayload[] = Array.isArray(parsedRaw) &&
    parsedRaw.length > 0 &&
    typeof parsedRaw[0] === "object" &&
    parsedRaw[0] !== null &&
    "data" in parsedRaw[0]
    ? (parsedRaw as SheetPayload[])
    : [{ sheet: "Hoja 1", data: (parsedRaw as unknown[][]) ?? [] }];

  let matchedSheet: SheetPayload | null = null;
  let colMap: ColumnMap | null = null;

  for (const sheet of sheets) {
    const candidate = matchColumnMap(sheet.data);
    if (candidate) {
      matchedSheet = sheet;
      colMap = candidate;
      break;
    }
  }

  if (!matchedSheet || !colMap) {
    return {
      ok: false,
      error:
        "El archivo no tiene las columnas requeridas: Categoría/Marca, Descripción, PVP Divisas ($) y PVP Bs ($).",
      status: 400,
    };
  }

  const rows: RawExcelProductRow[] = [];
  for (let i = colMap.headerRowIndex + 1; i < matchedSheet.data.length; i += 1) {
    const row = matchedSheet.data[i];
    if (!Array.isArray(row) || isRowEmpty(row)) continue;

    rows.push({
      rowNumber: i + 1,
      rawCategory: row[colMap.categoryCol],
      rawDescription: row[colMap.descriptionCol],
      rawDivisas: row[colMap.divisasCol],
      rawReferencial: row[colMap.referencialCol],
      hasForaneoColumn: colMap.foraneoCol !== -1,
      rawForaneo: colMap.foraneoCol !== -1 ? row[colMap.foraneoCol] : undefined,
    });

    if (rows.length > MAX_EXCEL_ROWS) {
      return {
        ok: false,
        error: `El archivo supera el límite máximo de ${MAX_EXCEL_ROWS} filas permitido.`,
        status: 400,
      };
    }
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: "El archivo no contiene filas de productos para importar.",
      status: 400,
    };
  }

  return {
    ok: true,
    data: {
      sheetName: matchedSheet.sheet,
      totalDataRows: rows.length,
      rows,
    },
  };
}
