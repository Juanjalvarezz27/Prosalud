import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getCaracasCalendarDate } from "../src/lib/dates.ts";
import { buildFiscalCopyPdf } from "../src/lib/fiscal/copy-pdf.ts";
import {
  buildLibroVentasReport,
  generateLibroVentasCsv,
  generateLibroVentasXlsx,
} from "../src/lib/fiscal/libro-ventas.ts";
import {
  emitFiscalDocument,
  ensureFiscalConfig,
  FiscalServiceError,
  voidFiscalDocument,
} from "../src/lib/fiscal/service.ts";
import { prisma } from "../src/lib/prisma.ts";

const TEST_PREFIX = `TST${Date.now().toString().slice(-6)}`;
const createdFiscalIds: string[] = [];
let createdNoteId: string | null = null;
let initialConfigBackup: {
  proximoNumeroFactura: number;
  proximoNumeroNotaCredito: number;
  proximoNumeroNotaDebito: number;
  proximoNumeroControl: number;
} | null = null;

describe("Reglas de negocio e integración SENIAT (Facturación Fiscal)", () => {
  after(async () => {
    // Limpieza estricta solo de registros creados por esta prueba
    if (createdFiscalIds.length > 0) {
      await prisma.auditoriaFiscal.deleteMany({
        where: { facturaId: { in: createdFiscalIds } },
      });
      await prisma.facturaFiscalItem.deleteMany({
        where: { facturaId: { in: createdFiscalIds } },
      });
      // Borrar derivadas (NC/ND) antes que las facturas padre
      await prisma.facturaFiscal.deleteMany({
        where: {
          id: { in: createdFiscalIds },
          facturaAfectadaId: { not: null },
        },
      });
      await prisma.facturaFiscal.deleteMany({
        where: { id: { in: createdFiscalIds } },
      });
    }
    if (createdNoteId) {
      await prisma.deliveryNote.delete({ where: { id: createdNoteId } }).catch(() => {});
    }
    if (initialConfigBackup) {
      await prisma.configuracionFiscal.update({
        where: { id: "default" },
        data: initialConfigBackup,
      });
    }
    await prisma.$disconnect();
  });

  it("verifica inmutabilidad de endpoints: no existen PUT, PATCH ni DELETE en /api/fiscal/documentos/[id]", () => {
    const routeSrc = readFileSync(
      join(process.cwd(), "src/app/api/fiscal/documentos/[id]/route.ts"),
      "utf8"
    );
    assert.equal(/export\s+async\s+function\s+(PUT|PATCH|DELETE)/.test(routeSrc), false);
  });

  it("bloquea emisión sin domicilioFiscal del cliente", async () => {
    await assert.rejects(
      () =>
        emitFiscalDocument(
          {
            tipoDocumento: "FACTURA",
            numeroControl: `${TEST_PREFIX}-0001`,
            condicionPago: "CONTADO",
            tasaBcv: "50.0000",
            clienteNombre: "Cliente Sin Domicilio",
            clienteRif: "J-12345678-9",
            clienteDomicilioFiscal: "",
            clienteTelefono: "+58 412-1111111",
            items: [
              {
                descripcion: "Producto prueba",
                cantidad: 1,
                precioBs: "100.00",
                tipoImpuesto: "GRAVADO_16",
              },
            ],
          },
          { id: "test-actor", name: "Tester Fiscal" }
        ),
      (err: unknown) =>
        err instanceof FiscalServiceError &&
        err.status === 400 &&
        err.field === "clienteDomicilioFiscal"
    );
  });

  it("emite factura, rechaza N° de control duplicado, emite NC, anula y permite refacturar Nota de Entrega", async () => {
    const cfg = await ensureFiscalConfig();
    initialConfigBackup = {
      proximoNumeroFactura: cfg.proximoNumeroFactura,
      proximoNumeroNotaCredito: cfg.proximoNumeroNotaCredito,
      proximoNumeroNotaDebito: cfg.proximoNumeroNotaDebito,
      proximoNumeroControl: cfg.proximoNumeroControl,
    };

    // Crear Nota de Entrega temporal para probar unicidad activa y refacturación tras anular
    const seqNum = 900000 + Math.floor(Math.random() * 90000);
    const note = await prisma.deliveryNote.create({
      data: {
        sequenceNumber: seqNum,
        noteNumber: `${TEST_PREFIX}-NE`,
        clientNameSnapshot: "Cliente Fiscal Prueba, C.A.",
        clientRifSnapshot: "J-40123456-7",
        clientAddressSnapshot: "Av. Bolívar, Valera, Trujillo",
        clientPhoneSnapshot: "+58 412-2222222",
        bcvRateSnapshot: "50.00000000",
        bcvRateDateSnapshot: "2026-12-17",
        subtotalRef: "10.00",
        subtotalDivisas: "8.00",
        totalRef: "10.00",
        totalDivisas: "8.00",
        totalBs: "500.00",
        pendingRefBalance: "10.00",
        dueDate: "2026-12-27",
        creatorNameSnapshot: "Tester",
      },
      select: { id: true },
    });
    createdNoteId = note.id;

    // 1. Emitir Factura #1
    const ctrl1 = `${TEST_PREFIX}-C1`;
    const fac1 = await emitFiscalDocument(
      {
        tipoDocumento: "FACTURA",
        numeroControl: ctrl1,
        condicionPago: "CONTADO",
        tasaBcv: "50.0000",
        clienteNombre: "Cliente Fiscal Prueba, C.A.",
        clienteRif: "J-40123456-7",
        clienteDomicilioFiscal: "Av. Bolívar, Valera, Estado Trujillo",
        clienteTelefono: "+58 412-2222222",
        notaEntregaId: note.id,
        items: [
          {
            descripcion: "Insumo médico A",
            cantidad: 1,
            precioBs: "500.00",
            tipoImpuesto: "GRAVADO_16",
          },
        ],
      },
      { id: "test-actor", name: "Tester Fiscal" }
    );
    createdFiscalIds.push(fac1.id);
    assert.equal(fac1.estado, "EMITIDA");
    assert.equal(fac1.numeroControl, ctrl1);

    // 2. Rechazar N° de Control duplicado con HTTP 400
    await assert.rejects(
      () =>
        emitFiscalDocument(
          {
            tipoDocumento: "FACTURA",
            numeroControl: ctrl1,
            condicionPago: "CONTADO",
            tasaBcv: "50.0000",
            clienteNombre: "Otro Cliente, C.A.",
            clienteRif: "J-40999999-1",
            clienteDomicilioFiscal: "Calle Principal, Valera, Trujillo",
            clienteTelefono: "+58 414-3333333",
            items: [
              {
                descripcion: "Insumo B",
                cantidad: 1,
                precioBs: "100.00",
                tipoImpuesto: "EXENTO",
              },
            ],
          },
          { id: "test-actor", name: "Tester Fiscal" }
        ),
      (err: unknown) => err instanceof FiscalServiceError && err.status === 400
    );

    // 2b. Rechazar N° de Factura duplicado del talonario físico con HTTP 400
    await assert.rejects(
      () =>
        emitFiscalDocument(
          {
            tipoDocumento: "FACTURA",
            numeroDocumento: fac1.numeroDocumento,
            numeroControl: `${TEST_PREFIX}-C-NEW`,
            condicionPago: "CONTADO",
            tasaBcv: "50.0000",
            clienteNombre: "Otro Cliente, C.A.",
            clienteRif: "J-40999999-1",
            clienteDomicilioFiscal: "Calle Principal, Valera, Trujillo",
            clienteTelefono: "+58 414-3333333",
            items: [
              {
                descripcion: "Insumo B",
                cantidad: 1,
                precioBs: "100.00",
                tipoImpuesto: "EXENTO",
              },
            ],
          },
          { id: "test-actor", name: "Tester Fiscal" }
        ),
      (err: unknown) =>
        err instanceof FiscalServiceError &&
        err.status === 400 &&
        err.field === "numeroDocumento"
    );

    // 3. Rechazar Nota de Crédito sin factura afectada
    await assert.rejects(
      () =>
        emitFiscalDocument(
          {
            tipoDocumento: "NOTA_CREDITO",
            numeroControl: `${TEST_PREFIX}-NC0`,
            condicionPago: "CONTADO",
            tasaBcv: "50.0000",
            clienteNombre: "Cliente Fiscal Prueba, C.A.",
            clienteRif: "J-40123456-7",
            clienteDomicilioFiscal: "Av. Bolívar, Valera, Estado Trujillo",
            clienteTelefono: "+58 412-2222222",
            items: [
              {
                descripcion: "Devolución parcial",
                cantidad: 1,
                precioBs: "100.00",
                tipoImpuesto: "GRAVADO_16",
              },
            ],
          },
          { id: "test-actor", name: "Tester Fiscal" }
        ),
      (err: unknown) => err instanceof FiscalServiceError && err.status === 400
    );

    // 4. Emitir Nota de Crédito válida afectando fac1
    const nc1 = await emitFiscalDocument(
      {
        tipoDocumento: "NOTA_CREDITO",
        numeroControl: `${TEST_PREFIX}-NC1`,
        condicionPago: "CONTADO",
        tasaBcv: "50.0000",
        clienteNombre: "Cliente Fiscal Prueba, C.A.",
        clienteRif: "J-40123456-7",
        clienteDomicilioFiscal: "Av. Bolívar, Valera, Estado Trujillo",
        clienteTelefono: "+58 412-2222222",
        facturaAfectadaId: fac1.id,
        items: [
          {
            descripcion: "Devolución parcial",
            cantidad: 1,
            precioBs: "100.00",
            tipoImpuesto: "GRAVADO_16",
          },
        ],
      },
      { id: "test-actor", name: "Tester Fiscal", role: "ADMIN" }
    );
    createdFiscalIds.push(nc1.id);
    assert.equal(nc1.facturaAfectadaId, fac1.id);

    // 4b. Rechazar Nota de Crédito que excede el saldo acreditable de fac1
    await assert.rejects(
      () =>
        emitFiscalDocument(
          {
            tipoDocumento: "NOTA_CREDITO",
            numeroControl: `${TEST_PREFIX}-NC-EXC`,
            condicionPago: "CONTADO",
            tasaBcv: "50.0000",
            clienteNombre: "Cliente Fiscal Prueba, C.A.",
            clienteRif: "J-40123456-7",
            clienteDomicilioFiscal: "Av. Bolívar, Valera, Estado Trujillo",
            clienteTelefono: "+58 412-2222222",
            facturaAfectadaId: fac1.id,
            items: [
              {
                descripcion: "Exceso de crédito",
                cantidad: 1,
                precioBs: "900.00",
                tipoImpuesto: "GRAVADO_16",
              },
            ],
          },
          { id: "test-actor", name: "Tester Fiscal", role: "ADMIN" }
        ),
      (err: unknown) => err instanceof FiscalServiceError && err.status === 400
    );

    // 4c. Verificar generación de Copia PDF vectorial real con pdf-lib
    const pdfBytes = await buildFiscalCopyPdf(fac1);
    assert.ok(pdfBytes.length > 2000);
    assert.equal(Buffer.from(pdfBytes.slice(0, 5)).toString("ascii"), "%PDF-");

    // 5. Bloquear anulación de fac1 mientras tenga una Nota de Crédito EMITIDA (evita doble descuento de IVA)
    await assert.rejects(
      () =>
        voidFiscalDocument(
          fac1.id,
          "Intento de anular factura con devolución activa",
          { id: "admin-1", name: "Admin Test", role: "ADMIN" }
        ),
      (err: unknown) => err instanceof FiscalServiceError && err.status === 400
    );

    const nowCal = getCaracasCalendarDate();
    const libroConNc = await buildLibroVentasReport(nowCal.year, nowCal.month);
    const nc1Row = libroConNc.rows.find((r) => r.id === nc1.id);
    assert.ok(nc1Row);
    assert.equal(nc1Row.totalVentasIncIvaBs.startsWith("-"), true);

    // Al anular primero la NC asociada, ya se permite anular fac1 y queda en 0.00 en Libro de Ventas
    await voidFiscalDocument(
      nc1.id,
      "Anulación previa de Nota de Crédito de prueba",
      { id: "admin-1", name: "Admin Test", role: "ADMIN" }
    );
    const voided = await voidFiscalDocument(
      fac1.id,
      "Error de impresión en hoja de forma libre preimpresa",
      { id: "admin-1", name: "Admin Test", role: "ADMIN" }
    );
    assert.equal(voided.estado, "ANULADA");

    const libro = await buildLibroVentasReport(nowCal.year, nowCal.month);
    const fac1Row = libro.rows.find((r) => r.id === fac1.id);
    assert.ok(fac1Row);
    assert.equal(fac1Row.estado, "ANULADA");
    assert.equal(fac1Row.totalVentasIncIvaBs, "0.00");

    // Verificar exportación XLSX y CSV
    const xlsxBuf = await generateLibroVentasXlsx(libro);
    assert.ok(xlsxBuf.length > 500);
    const csv = generateLibroVentasCsv(libro);
    assert.equal(csv.startsWith("\uFEFF"), true);

    // 6. Tras anular fac1, la Nota de Entrega permite refacturar con nuevo correlativo y control
    const fac2 = await emitFiscalDocument(
      {
        tipoDocumento: "FACTURA",
        numeroControl: `${TEST_PREFIX}-C2`,
        condicionPago: "CONTADO",
        tasaBcv: "50.0000",
        clienteNombre: "Cliente Fiscal Prueba, C.A.",
        clienteRif: "J-40123456-7",
        clienteDomicilioFiscal: "Av. Bolívar, Valera, Estado Trujillo",
        clienteTelefono: "+58 412-2222222",
        notaEntregaId: note.id,
        items: [
          {
            descripcion: "Insumo médico A",
            cantidad: 1,
            precioBs: "500.00",
            tipoImpuesto: "GRAVADO_16",
          },
        ],
      },
      { id: "test-actor", name: "Tester Fiscal" }
    );
    createdFiscalIds.push(fac2.id);
    assert.equal(fac2.estado, "EMITIDA");
    assert.notEqual(fac2.numeroDocumento, fac1.numeroDocumento);
  });
});
