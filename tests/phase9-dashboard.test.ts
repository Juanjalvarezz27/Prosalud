import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasPermission } from "../src/lib/auth/permissions.ts";
import {
  getDashboardStats,
  parseDashboardFilters,
} from "../src/lib/dashboard/queries.ts";
import { prisma } from "../src/lib/prisma.ts";

describe("Fase 9 — Estadísticas y alertas de cobro (9.1–9.6 / Anexo A.2 / R17)", () => {
  const createdUserIds: string[] = [];
  const createdClientIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdQuoteIds: string[] = [];
  const createdNoteIds: string[] = [];

  let t1Id: string;
  let t2Id: string;
  let anaId: string;
  let betoId: string;
  let carlaId: string;
  let p1Id: string;
  let p2Id: string;
  let p3Id: string;
  let voidedNoteId: string;
  let overdueNoteNumber: string;
  let dueSoonNoteNumber: string;

  before(async () => {
    const suffix = Date.now();

    const [t1, t2] = await Promise.all([
      prisma.user.create({
        data: {
          name: `T1_${suffix}`,
          email: `t1_${suffix}@prosalud.local`,
          passwordHash: "hash_dummy",
          role: "TRABAJADOR",
        },
      }),
      prisma.user.create({
        data: {
          name: `T2_${suffix}`,
          email: `t2_${suffix}@prosalud.local`,
          passwordHash: "hash_dummy",
          role: "TRABAJADOR",
        },
      }),
    ]);
    t1Id = t1.id;
    t2Id = t2.id;
    createdUserIds.push(t1.id, t2.id);

    const category = await prisma.category.create({
      data: {
        name: `Cat9_${suffix}`,
        normalizedName: `cat9_${suffix}`,
      },
    });
    createdCategoryIds.push(category.id);

    const [p1, p2, p3] = await Promise.all([
      prisma.product.create({
        data: {
          categoryId: category.id,
          description: `P1_${suffix}`,
          normalizedDescription: `p1_${suffix}`,
          priceDivisas: 30,
          priceReferencial: 40,
        },
      }),
      prisma.product.create({
        data: {
          categoryId: category.id,
          description: `P2_${suffix}`,
          normalizedDescription: `p2_${suffix}`,
          priceDivisas: 28,
          priceReferencial: 35,
        },
      }),
      prisma.product.create({
        data: {
          categoryId: category.id,
          description: `P3_${suffix}`,
          normalizedDescription: `p3_${suffix}`,
          priceDivisas: 20,
          priceReferencial: 25,
        },
      }),
    ]);
    p1Id = p1.id;
    p2Id = p2.id;
    p3Id = p3.id;
    createdProductIds.push(p1.id, p2.id, p3.id);

    const [ana, beto, carla] = await Promise.all([
      prisma.client.create({
        data: {
          name: `Ana_${suffix}`,
          rif: `V-${String(suffix).slice(-8)}1`,
          normalizedRif: `v-${String(suffix).slice(-8)}1`,
          phone: "04141112233",
        },
      }),
      prisma.client.create({
        data: {
          name: `Beto_${suffix}`,
          rif: `V-${String(suffix).slice(-8)}2`,
          normalizedRif: `v-${String(suffix).slice(-8)}2`,
          phone: "04142223344",
        },
      }),
      prisma.client.create({
        data: {
          name: `Carla_${suffix}`,
          rif: `V-${String(suffix).slice(-8)}3`,
          normalizedRif: `v-${String(suffix).slice(-8)}3`,
          phone: "04143334455",
        },
      }),
    ]);
    anaId = ana.id;
    betoId = beto.id;
    carlaId = carla.id;
    createdClientIds.push(ana.id, beto.id, carla.id);

    // Base sequence numbers altos para no colisionar con notas existentes
    const baseSeq = 900_000 + (suffix % 90_000);

    // Crear 5 cotizaciones convertidas en dic 2099 (A.2)
    for (let i = 0; i < 5; i++) {
      const q = await prisma.quote.create({
        data: {
          sequenceNumber: baseSeq + i,
          quoteNumber: `COT-9-${suffix}-${i}`,
          clientId: anaId,
          clientNameSnapshot: ana.name,
          bcvRateSnapshot: 40,
          bcvRateDateSnapshot: "2099-12-01",
          subtotalRef: 100,
          subtotalDivisas: 78,
          totalRef: 100,
          totalDivisas: 78,
          totalBs: 4000,
          convertedAt: new Date("2099-12-05T14:00:00-04:00"),
          convertedToNoteNumber: `NE-9-${suffix}-${i}`,
          createdById: t1Id,
          creatorNameSnapshot: t1.name,
        },
      });
      createdQuoteIds.push(q.id);
    }

    // Nota 00: 02/12/2099, Ana, T1, $100 ref, Pagada en efectivo $78, P1x2 + P2x1 + P3x5
    const n0 = await prisma.deliveryNote.create({
      data: {
        sequenceNumber: baseSeq + 10,
        noteNumber: `NE-9-${suffix}-00`,
        quoteId: createdQuoteIds[0],
        clientId: anaId,
        clientNameSnapshot: ana.name,
        bcvRateSnapshot: 40,
        bcvRateDateSnapshot: "2099-12-02",
        subtotalRef: 100,
        subtotalDivisas: 78,
        totalRef: 100,
        totalDivisas: 78,
        totalBs: 4000,
        pendingRefBalance: 0,
        status: "PAID",
        dueDate: "2099-12-12",
        issuedAt: new Date("2099-12-02T10:00:00-04:00"),
        createdById: t1Id,
        creatorNameSnapshot: t1.name,
        items: {
          create: [
            {
              lineOrder: 0,
              productId: p1Id,
              descriptionSnapshot: p1.description,
              quantity: 2,
              priceDivisasSnapshot: 15,
              priceRefSnapshot: 20,
              totalRef: 40,
              totalDivisas: 30,
              pendingRefBalance: 0,
            },
            {
              lineOrder: 1,
              productId: p2Id,
              descriptionSnapshot: p2.description,
              quantity: 1,
              priceDivisasSnapshot: 28,
              priceRefSnapshot: 35,
              totalRef: 35,
              totalDivisas: 28,
              pendingRefBalance: 0,
            },
            {
              lineOrder: 2,
              productId: p3Id,
              descriptionSnapshot: p3.description,
              quantity: 5,
              priceDivisasSnapshot: 4,
              priceRefSnapshot: 5,
              totalRef: 25,
              totalDivisas: 20,
              pendingRefBalance: 0,
            },
          ],
        },
        payments: {
          create: {
            mode: "BY_PRODUCTS",
            bcvRateSnapshot: 40,
            bcvRateDateSnapshot: "2099-12-02",
            totalCashUsd: 78,
            totalBs: 0,
            totalRefCanceled: 100,
            paidAt: new Date("2099-12-02T10:05:00-04:00"),
            createdById: t1Id,
            creatorNameSnapshot: t1.name,
            methods: {
              create: { method: "CASH_USD", amount: 78 },
            },
          },
        },
      },
    });
    createdNoteIds.push(n0.id);

    // Nota 01: 03/12/2099, Carla, T2, $50 ref, Crédito sin abonos, vence 13/12 (vencida al 18/12), P1x1
    overdueNoteNumber = `NE-9-${suffix}-01`;
    const n1 = await prisma.deliveryNote.create({
      data: {
        sequenceNumber: baseSeq + 11,
        noteNumber: overdueNoteNumber,
        quoteId: createdQuoteIds[1],
        clientId: carlaId,
        clientNameSnapshot: carla.name,
        clientPhoneSnapshot: carla.phone,
        bcvRateSnapshot: 40,
        bcvRateDateSnapshot: "2099-12-03",
        subtotalRef: 50,
        subtotalDivisas: 40,
        totalRef: 50,
        totalDivisas: 40,
        totalBs: 2000,
        pendingRefBalance: 50,
        status: "OVERDUE",
        dueDate: "2099-12-13",
        issuedAt: new Date("2099-12-03T11:00:00-04:00"),
        createdById: t2Id,
        creatorNameSnapshot: t2.name,
        items: {
          create: [
            {
              lineOrder: 0,
              productId: p1Id,
              descriptionSnapshot: p1.description,
              quantity: 1,
              priceDivisasSnapshot: 40,
              priceRefSnapshot: 50,
              totalRef: 50,
              totalDivisas: 40,
              pendingRefBalance: 50,
            },
          ],
        },
      },
    });
    createdNoteIds.push(n1.id);

    // Nota 02: 05/12/2099, Beto, T2, $200 ref, Pagada transferencia 8.000 Bs, P1x5
    const n2 = await prisma.deliveryNote.create({
      data: {
        sequenceNumber: baseSeq + 12,
        noteNumber: `NE-9-${suffix}-02`,
        quoteId: createdQuoteIds[2],
        clientId: betoId,
        clientNameSnapshot: beto.name,
        bcvRateSnapshot: 40,
        bcvRateDateSnapshot: "2099-12-05",
        subtotalRef: 200,
        subtotalDivisas: 160,
        totalRef: 200,
        totalDivisas: 160,
        totalBs: 8000,
        pendingRefBalance: 0,
        status: "PAID",
        dueDate: "2099-12-15",
        issuedAt: new Date("2099-12-05T12:00:00-04:00"),
        createdById: t2Id,
        creatorNameSnapshot: t2.name,
        items: {
          create: [
            {
              lineOrder: 0,
              productId: p1Id,
              descriptionSnapshot: p1.description,
              quantity: 5,
              priceDivisasSnapshot: 32,
              priceRefSnapshot: 40,
              totalRef: 200,
              totalDivisas: 160,
              pendingRefBalance: 0,
            },
          ],
        },
        payments: {
          create: {
            mode: "BY_AMOUNT",
            bcvRateSnapshot: 40,
            bcvRateDateSnapshot: "2099-12-05",
            totalCashUsd: 0,
            totalBs: 8000,
            totalRefCanceled: 200,
            paidAt: new Date("2099-12-05T12:10:00-04:00"),
            createdById: t2Id,
            creatorNameSnapshot: t2.name,
            methods: {
              create: {
                method: "TRANSFER_BS",
                amount: 8000,
                reference: "TRF9001",
              },
            },
          },
        },
      },
    });
    createdNoteIds.push(n2.id);

    // Nota 03: 06/12/2099, Beto, T1, $500 ref, ANULADA (no debe contar en ningún indicador)
    const n3 = await prisma.deliveryNote.create({
      data: {
        sequenceNumber: baseSeq + 13,
        noteNumber: `NE-9-${suffix}-03`,
        quoteId: createdQuoteIds[3],
        clientId: betoId,
        clientNameSnapshot: beto.name,
        bcvRateSnapshot: 40,
        bcvRateDateSnapshot: "2099-12-06",
        subtotalRef: 500,
        subtotalDivisas: 400,
        totalRef: 500,
        totalDivisas: 400,
        totalBs: 20000,
        pendingRefBalance: 500,
        status: "VOIDED",
        dueDate: "2099-12-16",
        issuedAt: new Date("2099-12-06T12:00:00-04:00"),
        voidedAt: new Date("2099-12-07T09:00:00-04:00"),
        voidReason: "Prueba de anulación Anexo A.2",
        createdById: t1Id,
        creatorNameSnapshot: t1.name,
        items: {
          create: [
            {
              lineOrder: 0,
              productId: p3Id,
              descriptionSnapshot: p3.description,
              quantity: 50,
              priceDivisasSnapshot: 8,
              priceRefSnapshot: 10,
              totalRef: 500,
              totalDivisas: 400,
              pendingRefBalance: 500,
            },
          ],
        },
      },
    });
    voidedNoteId = n3.id;
    createdNoteIds.push(n3.id);

    // Nota 04: 10/12/2099, Ana, T1, $300 ref, abono 4.000 Bs pago móvil el 12/12 -> saldo $200, vence 20/12, P2x6 + P3x1
    dueSoonNoteNumber = `NE-9-${suffix}-04`;
    const n4 = await prisma.deliveryNote.create({
      data: {
        sequenceNumber: baseSeq + 14,
        noteNumber: dueSoonNoteNumber,
        quoteId: createdQuoteIds[4],
        clientId: anaId,
        clientNameSnapshot: ana.name,
        clientPhoneSnapshot: ana.phone,
        bcvRateSnapshot: 40,
        bcvRateDateSnapshot: "2099-12-10",
        subtotalRef: 300,
        subtotalDivisas: 240,
        totalRef: 300,
        totalDivisas: 240,
        totalBs: 12000,
        pendingRefBalance: 200,
        status: "PENDING",
        dueDate: "2099-12-20",
        issuedAt: new Date("2099-12-10T14:00:00-04:00"),
        createdById: t1Id,
        creatorNameSnapshot: t1.name,
        items: {
          create: [
            {
              lineOrder: 0,
              productId: p2Id,
              descriptionSnapshot: p2.description,
              quantity: 6,
              priceDivisasSnapshot: 35,
              priceRefSnapshot: 45,
              totalRef: 270,
              totalDivisas: 210,
              pendingRefBalance: 170,
            },
            {
              lineOrder: 1,
              productId: p3Id,
              descriptionSnapshot: p3.description,
              quantity: 1,
              priceDivisasSnapshot: 30,
              priceRefSnapshot: 30,
              totalRef: 30,
              totalDivisas: 30,
              pendingRefBalance: 30,
            },
          ],
        },
        payments: {
          create: {
            mode: "BY_AMOUNT",
            bcvRateSnapshot: 40,
            bcvRateDateSnapshot: "2099-12-12",
            totalCashUsd: 0,
            totalBs: 4000,
            totalRefCanceled: 100,
            paidAt: new Date("2099-12-12T10:00:00-04:00"),
            createdById: t1Id,
            creatorNameSnapshot: t1.name,
            methods: {
              create: {
                method: "MOBILE_PAYMENT_BS",
                amount: 4000,
                reference: "PM9002",
              },
            },
          },
        },
      },
    });
    createdNoteIds.push(n4.id);
  });

  after(async () => {
    if (createdNoteIds.length > 0) {
      await prisma.payment.deleteMany({
        where: { deliveryNoteId: { in: createdNoteIds } },
      });
      await prisma.deliveryNote.deleteMany({
        where: { id: { in: createdNoteIds } },
      });
    }
    if (createdQuoteIds.length > 0) {
      await prisma.quote.deleteMany({
        where: { id: { in: createdQuoteIds } },
      });
    }
    if (createdProductIds.length > 0) {
      await prisma.product.deleteMany({
        where: { id: { in: createdProductIds } },
      });
    }
    if (createdCategoryIds.length > 0) {
      await prisma.category.deleteMany({
        where: { id: { in: createdCategoryIds } },
      });
    }
    if (createdClientIds.length > 0) {
      await prisma.client.deleteMany({
        where: { id: { in: createdClientIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
  });

  it("coincide exactamente con los resultados esperados del Anexo A.2 y excluye notas anuladas", async () => {
    const today = new Date("2099-12-18T12:00:00-04:00");
    const stats = await getDashboardStats({ preset: "this_month" }, today);

    // Notas válidas del mes: 4 (la anulada no cuenta)
    assert.equal(stats.kpis.validNotesCount, 4);

    // Total vendido: $650,00; Total cobrado: $400,00 (S11)
    assert.equal(stats.kpis.totalSoldRef, 650);
    assert.equal(stats.kpis.totalCollectedRef, 400);

    // Cotizaciones convertidas: 5 (incluye la de la nota anulada, A.2)
    assert.equal(stats.kpis.convertedQuotesCount, 5);

    // Sin datos previos en noviembre 2099 -> null para mostrar "Sin datos previos"
    assert.equal(stats.kpis.comparison.hasPreviousData, false);
    assert.equal(stats.kpis.comparison.soldDeltaPct, null);
    assert.equal(stats.kpis.comparison.collectedDeltaPct, null);

    // Cobros recibidos por método
    assert.equal(stats.paymentMethods.cashUsd, 78);
    assert.equal(stats.paymentMethods.transferBs, 8000);
    assert.equal(stats.paymentMethods.mobilePaymentBs, 4000);

    // Ventas por trabajador: T1 = $400,00; T2 = $250,00
    assert.equal(stats.rankings.salesByWorker.length, 2);
    assert.equal(stats.rankings.salesByWorker[0].workerId, t1Id);
    assert.equal(stats.rankings.salesByWorker[0].totalRef, 400);
    assert.equal(stats.rankings.salesByWorker[1].workerId, t2Id);
    assert.equal(stats.rankings.salesByWorker[1].totalRef, 250);

    // Clientes que más compran: Ana $400,00; Beto $200,00; Carla $50,00
    assert.equal(stats.rankings.topClients.length, 3);
    assert.equal(stats.rankings.topClients[0].clientId, anaId);
    assert.equal(stats.rankings.topClients[0].totalRef, 400);
    assert.equal(stats.rankings.topClients[1].clientId, betoId);
    assert.equal(stats.rankings.topClients[1].totalRef, 200);
    assert.equal(stats.rankings.topClients[2].clientId, carlaId);
    assert.equal(stats.rankings.topClients[2].totalRef, 50);

    // Productos más vendidos (unidades): P1 = 8, P2 = 7, P3 = 6
    assert.equal(stats.rankings.topProducts.length, 3);
    assert.equal(stats.rankings.topProducts[0].productId, p1Id);
    assert.equal(stats.rankings.topProducts[0].unitsSold, 8);
    assert.equal(stats.rankings.topProducts[1].productId, p2Id);
    assert.equal(stats.rankings.topProducts[1].unitsSold, 7);
    assert.equal(stats.rankings.topProducts[2].productId, p3Id);
    assert.equal(stats.rankings.topProducts[2].unitsSold, 6);

    // Cuentas por cobrar y alertas (incluyen al menos $250 por cobrar, $50 vencido, $200 próx. a vencer)
    assert.ok(stats.receivables.totalReceivableRef >= 250);
    assert.ok(stats.receivables.totalOverdueRef >= 50);
    assert.ok(stats.receivables.totalDueSoonRef >= 200);

    const overdueAlert = stats.alerts.find(
      (a) => a.noteNumber === overdueNoteNumber
    );
    const dueSoonAlert = stats.alerts.find(
      (a) => a.noteNumber === dueSoonNoteNumber
    );
    const voidedAlert = stats.alerts.find((a) => a.noteId === voidedNoteId);

    assert.ok(overdueAlert, "Debe incluir alerta de nota vencida (Carla)");
    assert.equal(overdueAlert.isOverdue, true);
    assert.equal(overdueAlert.pendingRefBalance, 50);

    assert.ok(dueSoonAlert, "Debe incluir alerta de nota próxima a vencer (Ana)");
    assert.equal(dueSoonAlert.isOverdue, false);
    assert.equal(dueSoonAlert.daysRemaining, 2);
    assert.equal(dueSoonAlert.pendingRefBalance, 200);

    assert.equal(voidedAlert, undefined, "Nota anulada no genera alerta");
  });

  it("aplica filtros por rango de fechas en America/Caracas (9.6 / R17)", async () => {
    const today = new Date("2099-12-18T12:00:00-04:00");
    // Solo del 01 al 04 de diciembre: entran nota 00 ($100) y nota 01 ($50) -> $150 vendido, $100 cobrado
    const partial = await getDashboardStats(
      { from: "2099-12-01", to: "2099-12-04" },
      today
    );

    assert.equal(partial.filters.preset, "custom");
    assert.equal(partial.kpis.validNotesCount, 2);
    assert.equal(partial.kpis.totalSoldRef, 150);
    assert.equal(partial.kpis.totalCollectedRef, 100);

    const parsedPreset = parseDashboardFilters(
      { preset: "last_month" },
      today
    );
    assert.equal(parsedPreset.from, "2099-11-01");
    assert.equal(parsedPreset.to, "2099-11-30");
  });

  it("permite acceso en solo lectura a trabajadores y administradores (R12 / S8)", () => {
    assert.equal(hasPermission("ADMIN", "stats:read"), true);
    assert.equal(hasPermission("TRABAJADOR", "stats:read"), true);
  });
});
