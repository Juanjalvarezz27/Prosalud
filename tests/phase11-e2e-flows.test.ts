import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "../src/lib/prisma.ts";
import { hasPermission, type Permission } from "../src/lib/auth/permissions.ts";
import {
  checkLoginRateLimit,
  extractClientIp,
  recordLoginFailure,
} from "../src/lib/auth/login-rate-limit.ts";
import { fetchBcvRateWithFallback } from "../src/lib/bcv/providers.ts";
import { setManualBcvRate } from "../src/lib/bcv/service.ts";
import { validateManualBcvInput } from "../src/lib/bcv/validation.ts";
import { readProductsExcelBuffer } from "../src/lib/catalog/excel-reader.ts";
import { readClientsExcelBuffer } from "../src/lib/clients/excel-reader.ts";
import {
  convertQuoteToDeliveryNote,
  createDirectDeliveryNote,
  voidDeliveryNote,
} from "../src/lib/delivery-notes/service.ts";
import { registerDeliveryNotePayment } from "../src/lib/payments/service.ts";
import { createQuote } from "../src/lib/quotes/service.ts";

describe("Fase 11 (11.2 y 11.3) — Flujos E2E, seguridad y regresiones pre-producción", () => {
  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdQuoteIds: string[] = [];
  const createdNoteIds: string[] = [];
  const createdBcvIds: string[] = [];

  let adminActor: { id: string; name: string };
  let clientId: string;
  let product1Id: string;
  let product2Id: string;

  before(async () => {
    const suffix = Date.now();
    const admin = await prisma.user.create({
      data: {
        name: `E2E Admin ${suffix}`,
        email: `e2e_admin_${suffix}@prosalud.local`,
        passwordHash: "hash_dummy",
        role: "ADMIN",
      },
    });
    createdUserIds.push(admin.id);
    adminActor = { id: admin.id, name: admin.name };

    await prisma.bcvRate.deleteMany({
      where: { value: "999.00", createdById: { not: null } },
    });

    const activeBcv = await prisma.bcvRate.findFirst({
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
    });
    if (!activeBcv) {
      const bcv = await prisma.bcvRate.create({
        data: {
          value: "40.00",
          effectiveDate: "2026-12-08",
          source: "MANUAL",
          createdById: admin.id,
        },
      });
      createdBcvIds.push(bcv.id);
    }

    const rif = `J-${String(suffix).slice(-8)}-9`;
    const client = await prisma.client.create({
      data: {
        name: `Cliente E2E ${suffix}`,
        rif,
        normalizedRif: rif.toLowerCase(),
        address: "Valera, Edo. Trujillo",
        phone: "+58 412-2230842",
        createdById: admin.id,
      },
    });
    createdClientIds.push(client.id);
    clientId = client.id;

    const category = await prisma.category.create({
      data: {
        name: `Cat E2E ${suffix}`,
        normalizedName: `cat e2e ${suffix}`,
      },
    });
    createdCategoryIds.push(category.id);

    const p1 = await prisma.product.create({
      data: {
        categoryId: category.id,
        description: `Reactivo A ${suffix}`,
        normalizedDescription: `reactivo a ${suffix}`,
        priceDivisas: "20.00",
        priceReferencial: "25.00",
        priceStatus: "COMPLETO",
      },
    });
    const p2 = await prisma.product.create({
      data: {
        categoryId: category.id,
        description: `Reactivo B ${suffix}`,
        normalizedDescription: `reactivo b ${suffix}`,
        priceDivisas: "40.00",
        priceReferencial: "50.00",
        priceStatus: "COMPLETO",
      },
    });
    createdProductIds.push(p1.id, p2.id);
    product1Id = p1.id;
    product2Id = p2.id;
  });

  after(async () => {
    for (const id of createdNoteIds) {
      await prisma.payment.deleteMany({ where: { deliveryNoteId: id } });
      await prisma.deliveryNote.deleteMany({ where: { id } });
    }
    for (const id of createdQuoteIds) {
      await prisma.quote.deleteMany({ where: { id } });
    }
    for (const id of createdProductIds) {
      await prisma.product.deleteMany({ where: { id } });
    }
    for (const id of createdCategoryIds) {
      await prisma.category.deleteMany({ where: { id } });
    }
    for (const id of createdClientIds) {
      await prisma.client.deleteMany({ where: { id } });
    }
    for (const id of createdBcvIds) {
      await prisma.bcvRate.deleteMany({ where: { id } });
    }
    for (const id of createdUserIds) {
      await prisma.user.deleteMany({ where: { id } });
    }
  });

  it("Flujo 1: cotización → conversión a nota → pago total en efectivo $", async () => {
    const quoteRes = await createQuote(
      {
        clientId,
        lines: [{ productId: product1Id, quantity: 2 }],
      },
      adminActor
    );
    assert.equal(quoteRes.ok, true);
    if (!quoteRes.ok) return;
    createdQuoteIds.push(quoteRes.data.id);

    const convRes = await convertQuoteToDeliveryNote(
      quoteRes.data.id,
      { confirmRateChange: true },
      adminActor
    );
    assert.equal(convRes.ok, true);
    if (!convRes.ok) return;
    createdNoteIds.push(convRes.data.id);

    const payRes = await registerDeliveryNotePayment(
      convRes.data.id,
      {
        mode: "BY_AMOUNT",
        methods: [{ method: "CASH_USD", amount: "40.00" }],
      },
      adminActor
    );
    assert.equal(payRes.ok, true);
    if (!payRes.ok) return;
    assert.equal(payRes.data.status, "PAID");
    assert.equal(payRes.data.newPendingRefBalance, "0.00");
  });

  it("Flujo 2: cotización → conversión a nota → pago mixto por productos", async () => {
    const quoteRes = await createQuote(
      {
        clientId,
        lines: [
          { productId: product1Id, quantity: 1 }, // $20 div / $25 ref
          { productId: product2Id, quantity: 1 }, // $40 div / $50 ref
        ],
      },
      adminActor
    );
    assert.equal(quoteRes.ok, true);
    if (!quoteRes.ok) return;
    createdQuoteIds.push(quoteRes.data.id);

    const convRes = await convertQuoteToDeliveryNote(
      quoteRes.data.id,
      { confirmRateChange: true },
      adminActor
    );
    assert.equal(convRes.ok, true);
    if (!convRes.ok) return;
    createdNoteIds.push(convRes.data.id);

    const noteItems = await prisma.deliveryNoteItem.findMany({
      where: { deliveryNoteId: convRes.data.id },
      orderBy: { lineOrder: "asc" },
    });
    const note = await prisma.deliveryNote.findUniqueOrThrow({
      where: { id: convRes.data.id },
    });
    const activeRate = await prisma.bcvRate.findFirstOrThrow({
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
    });
    const exactBs = (50 * Number(activeRate.value.toString())).toFixed(2);
    assert.ok(note.noteNumber);

    const payRes = await registerDeliveryNotePayment(
      convRes.data.id,
      {
        mode: "BY_PRODUCTS",
        cashUsdLineIds: [noteItems[0].id],
        bsLineIds: [noteItems[1].id],
        methods: [
          { method: "CASH_USD", amount: "20.00" },
          { method: "MOBILE_PAYMENT_BS", amount: exactBs, reference: "REF9988" },
        ],
      },
      adminActor
    );
    assert.equal(payRes.ok, true);
    if (!payRes.ok) return;
    assert.equal(payRes.data.status, "PAID");
    assert.equal(payRes.data.newPendingRefBalance, "0.00");
  });

  it("Flujo 3: nota directa a crédito → abonos parciales en Bs y efectivo $ hasta saldo 0", async () => {
    const noteRes = await createDirectDeliveryNote(
      {
        clientId,
        lines: [{ productId: product1Id, quantity: 2 }], // $40 div / $50 ref
      },
      adminActor
    );
    assert.equal(noteRes.ok, true);
    if (!noteRes.ok) return;
    createdNoteIds.push(noteRes.data.id);
    assert.equal(noteRes.data.paymentTerm, "CREDITO");

    // Primer abono parcial de $20 efectivo ($25 ref cubierto)
    const pay1 = await registerDeliveryNotePayment(
      noteRes.data.id,
      {
        mode: "BY_AMOUNT",
        methods: [{ method: "CASH_USD", amount: "20.00" }],
      },
      adminActor
    );
    assert.equal(pay1.ok, true);
    if (!pay1.ok) return;
    assert.equal(pay1.data.status, "PENDING");
    assert.equal(pay1.data.newPendingRefBalance, "25.00");

    // Segundo abono en Bs por los $25 ref restantes
    const activeRate = await prisma.bcvRate.findFirstOrThrow({
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
    });
    const exactBsRemaining = (25 * Number(activeRate.value.toString())).toFixed(2);
    const pay2 = await registerDeliveryNotePayment(
      noteRes.data.id,
      {
        mode: "BY_AMOUNT",
        methods: [
          { method: "TRANSFER_BS", amount: exactBsRemaining, reference: "TRF12345" },
        ],
      },
      adminActor
    );
    assert.equal(pay2.ok, true);
    if (!pay2.ok) return;
    assert.equal(pay2.data.status, "PAID");
    assert.equal(pay2.data.newPendingRefBalance, "0.00");
  });

  it("Flujo 4: anulación por admin exige motivo obligatorio y anula correctamente", async () => {
    const noteRes = await createDirectDeliveryNote(
      {
        clientId,
        lines: [{ productId: product1Id, quantity: 1 }],
      },
      adminActor
    );
    assert.equal(noteRes.ok, true);
    if (!noteRes.ok) return;
    createdNoteIds.push(noteRes.data.id);

    const shortReason = await voidDeliveryNote(noteRes.data.id, "no", adminActor);
    assert.equal(shortReason.ok, false);
    if (!shortReason.ok) assert.equal(shortReason.status, 400);

    const voidOk = await voidDeliveryNote(
      noteRes.data.id,
      "Cliente canceló pedido completo antes del despacho",
      adminActor
    );
    assert.equal(voidOk.ok, true);
    if (voidOk.ok) {
      const voidedRow = await prisma.deliveryNote.findUniqueOrThrow({
        where: { id: noteRes.data.id },
        select: { status: true },
      });
      assert.equal(voidedRow.status, "VOIDED");
    }
  });

  it("Flujo 5: fallback BCV cuando falla fuente principal + validación manual >35%", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("ve.dolarapi.com")) {
        return new Response("down", { status: 503 });
      }
      return new Response(
        JSON.stringify({
          result: "success",
          time_last_update_unix: Math.floor(Date.UTC(2026, 11, 8, 15, 0, 0) / 1000),
          rates: { VES: 42.5 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const fallbackRes = await fetchBcvRateWithFallback({
      now: new Date(Date.UTC(2026, 11, 8, 16, 0, 0)),
      primaryFetch: mockFetch,
      fallbackFetch: mockFetch,
    });
    assert.equal(fallbackRes.source, "FALLBACK_API");
    assert.equal(fallbackRes.fallbackUsed, true);
    assert.equal(fallbackRes.quote.value, "42.5");

    const latestRateRow = await prisma.bcvRate.findFirstOrThrow({
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
      select: { value: true },
    });
    const doubledValue = (Number(latestRateRow.value.toString()) * 2).toFixed(2);

    const invalidConfirm = validateManualBcvInput({
      value: doubledValue,
      confirmLargeVariation: false,
    });
    assert.equal(invalidConfirm.ok, true);
    if (!invalidConfirm.ok) return;

    const needsConfirm = await setManualBcvRate({
      value: invalidConfirm.data.value,
      effectiveDate: invalidConfirm.data.effectiveDate,
      confirmLargeVariation: false,
      actor: adminActor,
    });
    if (needsConfirm.status === "created") {
      createdBcvIds.push(needsConfirm.rate.id);
    }
    assert.equal(needsConfirm.status, "confirmation_required");
    if (needsConfirm.status === "confirmation_required") {
      assert.equal(needsConfirm.variation.exceedsThreshold, true);
    }
  });

  it("Flujo 6: lectura de archivos Excel reales de catálogo y clientes sin errores estructurales", async () => {
    const productsBuf = await readFile(
      path.join(process.cwd(), "docs", "Lista_de_Precios_Agosto_2026.xlsx")
    );
    const parsedProducts = await readProductsExcelBuffer(productsBuf);
    assert.equal(parsedProducts.ok, true);
    if (parsedProducts.ok) {
      assert.ok(parsedProducts.data.rows.length > 0);
    }

    const clientsBuf = await readFile(
      path.join(process.cwd(), "docs", "Directorio_Clientes.xlsx")
    );
    const parsedClients = await readClientsExcelBuffer(clientsBuf);
    assert.equal(parsedClients.ok, true);
    if (parsedClients.ok) {
      assert.ok(parsedClients.data.rows.length > 0);
    }
  });

  it("Flujo 7 (11.3): permisos RBAC, protección anti-doble-conversión y rate-limit por cuenta", async () => {
    const forbiddenForWorker: Permission[] = [
      "bcv:set_manual",
      "products:manage",
      "products:import",
      "clients:manage",
      "quotes:delete",
      "notes:void",
      "users:manage",
      "company:manage",
    ];
    for (const perm of forbiddenForWorker) {
      assert.equal(hasPermission("TRABAJADOR", perm), false);
      assert.equal(hasPermission("ADMIN", perm), true);
    }

    const quoteRes = await createQuote(
      {
        clientId,
        lines: [{ productId: product1Id, quantity: 1 }],
      },
      adminActor
    );
    assert.equal(quoteRes.ok, true);
    if (!quoteRes.ok) return;
    createdQuoteIds.push(quoteRes.data.id);

    const [conv1, conv2] = await Promise.all([
      convertQuoteToDeliveryNote(quoteRes.data.id, { confirmRateChange: true }, adminActor),
      convertQuoteToDeliveryNote(quoteRes.data.id, { confirmRateChange: true }, adminActor),
    ]);
    const okCount = [conv1, conv2].filter((r) => r.ok).length;
    const conflictCount = [conv1, conv2].filter((r) => !r.ok && r.status === 409).length;
    for (const r of [conv1, conv2]) {
      if (r.ok) createdNoteIds.push(r.data.id);
    }
    assert.equal(okCount, 1);
    assert.equal(conflictCount, 1);

    const spoofingReq = new Request("http://localhost/api/auth/login", {
      headers: {
        "x-vercel-forwarded-for": "198.51.100.20",
        "x-forwarded-for": "1.2.3.4",
      },
    });
    assert.equal(extractClientIp(spoofingReq), "198.51.100.20");

    const testEmail = `brute_${Date.now()}@prosalud.local`;
    for (let i = 0; i < 15; i++) {
      recordLoginFailure(`10.0.0.${i}`, testEmail);
    }
    const blocked = checkLoginRateLimit("10.0.0.99", testEmail);
    assert.equal(blocked.allowed, false);
  });
});
