import readXlsxFile from "read-excel-file/node";
import {
  MAX_EXCEL_ROWS,
  validateExcelFileMeta,
} from "../catalog/excel-reader.ts";
import { normalizeCatalogKey } from "../catalog/normalize.ts";

export { validateExcelFileMeta };

export interface RawExcelClientRow {
  rowNumber: number;
  rawName: unknown;
  rawRif: unknown;
  rawAddress: unknown;
  rawPhone: unknown;
}

export interface ClientExcelReadResult {
  sheetName: string;
  totalDataRows: number;
  rows: RawExcelClientRow[];
}

export type ClientExcelReadResponse =
  | { ok: true; data: ClientExcelReadResult }
  | { ok: false; error: string; status: number };

interface SheetPayload {
  sheet: string;
  data: unknown[][];
}

interface ColumnMap {
  headerRowIndex: number;
  nameCol: number;
  rifCol: number;
  addressCol: number;
  phoneCol: number;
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

    let nameCol = -1;
    let rifCol = -1;
    let addressCol = -1;
    let phoneCol = -1;

    row.forEach((cell, colIndex) => {
      const h = normalizeHeader(cell);
      if (!h) return;

      if (
        nameCol === -1 &&
        (h === "nombre" ||
          h === "cliente" ||
          h === "nombre del cliente" ||
          h === "razon social" ||
          h.includes("nombre"))
      ) {
        nameCol = colIndex;
      } else if (
        rifCol === -1 &&
        (h === "rif" || h === "documento" || h === "cedula" || h === "ci/rif")
      ) {
        rifCol = colIndex;
      } else if (
        addressCol === -1 &&
        (h === "direccion" || h === "domicilio" || h.includes("direccion"))
      ) {
        addressCol = colIndex;
      } else if (
        phoneCol === -1 &&
        (h === "telefono" ||
          h === "whatsapp" ||
          h === "celular" ||
          h.includes("telefono"))
      ) {
        phoneCol = colIndex;
      }
    });

    if (nameCol !== -1 && rifCol !== -1) {
      return {
        headerRowIndex: i,
        nameCol,
        rifCol,
        addressCol,
        phoneCol,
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

// Lee y valida un buffer .xlsx de clientes (compatible con Directorio_Clientes.xlsx - 4.6 / R18)
export async function readClientsExcelBuffer(
  buffer: Buffer,
  fileName?: string
): Promise<ClientExcelReadResponse> {
  const metaCheck = validateExcelFileMeta({ name: fileName, size: buffer.length });
  if (!metaCheck.ok) {
    return metaCheck;
  }
  if (buffer.length < 4 || !buffer.subarray(0, 4).equals(ZIP_MAGIC)) {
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
      error: "No se pudo leer el archivo Excel. Verifica que sea un .xlsx válido.",
      status: 400,
    };
  }

  const sheets: SheetPayload[] = Array.isArray(parsedRaw)
    ? parsedRaw.filter(
        (item): item is SheetPayload =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as SheetPayload).sheet === "string" &&
          Array.isArray((item as SheetPayload).data)
      )
    : [];

  if (sheets.length === 0) {
    return {
      ok: false,
      error: "El archivo Excel no contiene hojas legibles.",
      status: 400,
    };
  }

  let selectedSheet: SheetPayload | null = null;
  let columnMap: ColumnMap | null = null;

  for (const s of sheets) {
    const matched = matchColumnMap(s.data);
    if (matched) {
      selectedSheet = s;
      columnMap = matched;
      break;
    }
  }

  if (!selectedSheet || !columnMap) {
    return {
      ok: false,
      error:
        "No se encontraron las columnas obligatorias (Nombre del cliente y RIF) en el archivo Excel.",
      status: 400,
    };
  }

  const dataRows: RawExcelClientRow[] = [];
  for (
    let i = columnMap.headerRowIndex + 1;
    i < selectedSheet.data.length;
    i += 1
  ) {
    const row = selectedSheet.data[i];
    if (!Array.isArray(row) || isRowEmpty(row)) continue;

    dataRows.push({
      rowNumber: i + 1,
      rawName: row[columnMap.nameCol] ?? null,
      rawRif: row[columnMap.rifCol] ?? null,
      rawAddress: columnMap.addressCol !== -1 ? (row[columnMap.addressCol] ?? null) : null,
      rawPhone: columnMap.phoneCol !== -1 ? (row[columnMap.phoneCol] ?? null) : null,
    });

    if (dataRows.length > MAX_EXCEL_ROWS) {
      return {
        ok: false,
        error: `El archivo supera el límite máximo de ${MAX_EXCEL_ROWS} filas permitido.`,
        status: 413,
      };
    }
  }

  if (dataRows.length === 0) {
    return {
      ok: false,
      error: "El archivo no contiene filas de clientes para importar.",
      status: 400,
    };
  }

  return {
    ok: true,
    data: {
      sheetName: selectedSheet.sheet,
      totalDataRows: dataRows.length,
      rows: dataRows,
    },
  };
}
