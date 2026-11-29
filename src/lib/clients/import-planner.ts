import type { RawExcelClientRow } from "./excel-reader.ts";
import { validateClientInput } from "./validation.ts";

export type ClientImportRowAction = "CREATE" | "DUPLICATE" | "ERROR";

export interface PlannedClientImportRow {
  rowNumber: number;
  action: ClientImportRowAction;
  name: string;
  rif: string;
  normalizedRif: string | null;
  address: string | null;
  phone: string | null;
  message: string;
}

export interface ClientImportPlanSummary {
  total: number;
  create: number;
  duplicate: number;
  error: number;
}

export interface ClientImportPlan {
  summary: ClientImportPlanSummary;
  rows: PlannedClientImportRow[];
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

// Clasifica cada fila del Excel en crear, duplicado o error sin modificar la BD (4.6)
export function planClientsImport(
  rawRows: RawExcelClientRow[],
  existingRifs: Map<string, { name: string; rif: string }>
): ClientImportPlan {
  const seenInFile = new Map<string, number>();
  const rows: PlannedClientImportRow[] = [];

  let create = 0;
  let duplicate = 0;
  let error = 0;

  for (const raw of rawRows) {
    const rawName = cellToString(raw.rawName);
    const rawRif = cellToString(raw.rawRif);
    const rawAddress = cellToString(raw.rawAddress);
    const rawPhone = cellToString(raw.rawPhone);

    const validated = validateClientInput({
      name: rawName,
      rif: rawRif,
      address: rawAddress || null,
      phone: rawPhone || null,
    });

    if (!validated.ok) {
      error += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "ERROR",
        name: rawName || "—",
        rif: rawRif || "—",
        normalizedRif: null,
        address: rawAddress || null,
        phone: rawPhone || null,
        message: validated.error,
      });
      continue;
    }

    const { name, rif, normalizedRif, address, phone } = validated.data;

    const dbMatch = existingRifs.get(normalizedRif);
    if (dbMatch) {
      duplicate += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "DUPLICATE",
        name,
        rif,
        normalizedRif,
        address,
        phone,
        message: `Ya existe en el sistema como "${dbMatch.name}" (${dbMatch.rif}).`,
      });
      continue;
    }

    const firstRow = seenInFile.get(normalizedRif);
    if (firstRow !== undefined) {
      duplicate += 1;
      rows.push({
        rowNumber: raw.rowNumber,
        action: "DUPLICATE",
        name,
        rif,
        normalizedRif,
        address,
        phone,
        message: `RIF repetido en el archivo (ya apareció en la fila ${firstRow}).`,
      });
      continue;
    }

    seenInFile.set(normalizedRif, raw.rowNumber);
    create += 1;
    rows.push({
      rowNumber: raw.rowNumber,
      action: "CREATE",
      name,
      rif,
      normalizedRif,
      address,
      phone,
      message: "Listo para importar.",
    });
  }

  return {
    summary: {
      total: rows.length,
      create,
      duplicate,
      error,
    },
    rows,
  };
}
