import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateProductInput } from "../src/lib/catalog/validation.ts";
import { computeProductPriceSummary } from "../src/lib/catalog/pricing.ts";
import { parseProductListFilters } from "../src/lib/catalog/filters.ts";
import { planProductImport } from "../src/lib/catalog/import-planner.ts";
import { calculateQuoteTotals } from "../src/lib/quotes/totals.ts";
import { computeDeliveryNoteLineAllocations } from "../src/lib/delivery-notes/balances.ts";
import { calculatePaymentAllocation } from "../src/lib/payments/calculator.ts";
import { parseCents, parseRate } from "../src/lib/money.ts";

describe("Precio Referencial Foráneo - Catálogo, Cotizaciones, Notas y Pagos", () => {
  it("valida priceReferencialForaneo opcional sin romper priceStatus COMPLETO", () => {
    const sinForaneo = validateProductInput({
      description: "Guante Latex M",
      priceDivisas: "10,00",
      priceReferencial: "12,50",
      priceReferencialForaneo: null,
    });
    assert.equal(sinForaneo.ok, true);
    if (sinForaneo.ok) {
      assert.equal(sinForaneo.data.priceReferencialForaneo, null);
      assert.equal(sinForaneo.data.priceStatus, "COMPLETO");
    }

    const conForaneo = validateProductInput({
      description: "Guante Latex M",
      priceDivisas: "10,00",
      priceReferencial: "12,50",
      priceReferencialForaneo: "15,25",
    });
    assert.equal(conForaneo.ok, true);
    if (conForaneo.ok) {
      assert.equal(conForaneo.data.priceReferencialForaneo, "15.25");
      assert.equal(conForaneo.data.priceStatus, "COMPLETO");
    }

    const invalido = validateProductInput({
      description: "Guante Latex M",
      priceDivisas: "10,00",
      priceReferencial: "12,50",
      priceReferencialForaneo: "0",
    });
    assert.equal(invalido.ok, false);
  });

  it("calcula el equivalente en Bs del precio ref. foráneo con tasa BCV", () => {
    const summary = computeProductPriceSummary({
      priceDivisas: "10.00",
      priceReferencial: "12.00",
      priceReferencialForaneo: "15.00",
      bcvRateValue: "40.00000000",
    });
    assert.equal(summary.referencialBsCents, "48000");
    assert.equal(summary.referencialForaneoBsCents, "60000");
    assert.ok(summary.referencialForaneoBsFormatted?.includes("600,00"));
  });

  it("filtra productos con y sin precio foráneo desde el filtro de precios", () => {
    const sin = parseProductListFilters({ priceStatus: "SIN_FORANEO" });
    assert.equal(sin.filters.priceStatus, "SIN_FORANEO");
    assert.equal(sin.where.priceReferencialForaneo, null);

    const con = parseProductListFilters({ priceStatus: "CON_FORANEO" });
    assert.equal(con.filters.priceStatus, "CON_FORANEO");
    assert.deepEqual(con.where.priceReferencialForaneo, { not: null });
  });

  it("importación Excel preserva priceReferencialForaneo si el archivo no trae la columna", () => {
    const plan = planProductImport(
      [
        {
          rowNumber: 2,
          rawCategory: "Insumos",
          rawDescription: "Jeringa 5ml",
          rawDivisas: 10,
          rawReferencial: 12,
          hasForaneoColumn: false,
        },
      ],
      [
        {
          id: "p1",
          categoryName: "Insumos",
          normalizedCategoryName: "insumos",
          description: "Jeringa 5ml",
          normalizedDescription: "jeringa 5ml",
          priceDivisas: "10.00",
          priceReferencial: "12.00",
          priceReferencialForaneo: "16.50",
        },
      ]
    );

    assert.equal(plan.summary.unchanged, 1);
    assert.equal(plan.rows[0].action, "UNCHANGED");
    assert.equal(plan.rows[0].priceReferencialForaneo, "16.50");
  });

  it("importación Excel actualiza priceReferencialForaneo cuando sí incluye la columna", () => {
    const plan = planProductImport(
      [
        {
          rowNumber: 2,
          rawCategory: "Insumos",
          rawDescription: "Jeringa 5ml",
          rawDivisas: 10,
          rawReferencial: 12,
          hasForaneoColumn: true,
          rawForaneo: 18.25,
        },
      ],
      [
        {
          id: "p1",
          categoryName: "Insumos",
          normalizedCategoryName: "insumos",
          description: "Jeringa 5ml",
          normalizedDescription: "jeringa 5ml",
          priceDivisas: "10.00",
          priceReferencial: "12.00",
          priceReferencialForaneo: "16.50",
        },
      ]
    );

    assert.equal(plan.summary.toUpdate, 1);
    assert.equal(plan.rows[0].action, "UPDATE");
    assert.equal(plan.rows[0].priceReferencialForaneo, "18.25");
    assert.equal(plan.rows[0].priceDiff?.foraneoChanged, true);
  });

  it("calcula totales triples en cotizaciones/notas y maneja líneas sin precio foráneo", () => {
    const completos = calculateQuoteTotals(
      [
        {
          productId: "p1",
          quantity: 2,
          priceDivisas: "10.00",
          priceReferencial: "12.00",
          priceReferencialForaneo: "15.00",
        },
      ],
      "40.00000000",
      { type: "PERCENTAGE", value: "10" }
    );

    assert.equal(completos.hasCompleteForaneo, true);
    assert.equal(completos.totalDivisasCents, 1800n);
    assert.equal(completos.totalRefCents, 2160n);
    assert.equal(completos.totalForaneoCents, 2700n);
    assert.equal(completos.totalBsForaneoCents, 108000n);

    const allocs = computeDeliveryNoteLineAllocations(completos);
    assert.equal(allocs[0].netForaneoCents, 2700n);

    const parcial = calculateQuoteTotals(
      [
        {
          productId: "p1",
          quantity: 1,
          priceDivisas: "10.00",
          priceReferencial: "12.00",
          priceReferencialForaneo: "15.00",
        },
        {
          productId: "p2",
          quantity: 1,
          priceDivisas: "5.00",
          priceReferencial: "6.00",
          priceReferencialForaneo: null,
        },
      ],
      "40.00000000"
    );

    assert.equal(parcial.isValidTotal, true);
    assert.equal(parcial.hasCompleteForaneo, false);
    assert.equal(parcial.missingForaneoCount, 1);
    assert.equal(parcial.totalForaneoCents, null);
    assert.equal(parcial.totalBsForaneoCents, null);
    assert.equal(parcial.lines[0].totalForaneoCents, 1500n);
    assert.equal(parcial.lines[1].totalForaneoCents, null);
  });

  it("cobra productos en Bs. Foráneo y combinados con Dólares y Bs. Ref.", () => {
    const rate = parseRate("40.00000000");
    const lines = [
      {
        id: "l1",
        lineOrder: 0,
        description: "Producto A",
        totalRefCents: parseCents("12.00"),
        totalDivisasCents: parseCents("10.00"),
        totalRefForaneoCents: parseCents("15.00"),
        pendingRefCents: parseCents("12.00"),
      },
      {
        id: "l2",
        lineOrder: 1,
        description: "Producto B",
        totalRefCents: parseCents("20.00"),
        totalDivisasCents: parseCents("16.00"),
        totalRefForaneoCents: null,
        pendingRefCents: parseCents("20.00"),
      },
    ];

    const res = calculatePaymentAllocation({
      lines,
      bcvRate: rate,
      input: {
        mode: "BY_PRODUCTS",
        cashUsdLineIds: ["l2"],
        bsForaneoLineIds: ["l1"],
      },
    });

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.totalCashUsdCents, 1600n);
      assert.equal(res.totalBsCents, 60000n); // $15.00 foráneo * 40 Bs/$ = 600.00 Bs
      assert.equal(res.newNotePendingRefCents, 0n);
      assert.equal(res.totalRefCanceledCents, 3200n);
    }

    const rechazado = calculatePaymentAllocation({
      lines,
      bcvRate: rate,
      input: {
        mode: "BY_PRODUCTS",
        cashUsdLineIds: [],
        bsForaneoLineIds: ["l2"],
      },
    });
    assert.equal(rechazado.ok, false);
  });
});
