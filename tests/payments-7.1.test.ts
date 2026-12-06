import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  convertRefCentsToBsCents,
  parseCents,
  parseRate,
} from "../src/lib/money.ts";
import {
  calculatePaymentAllocation,
  type PayableNoteLine,
} from "../src/lib/payments/calculator.ts";
import { sumPendingDivisasNumber } from "../src/lib/delivery-notes/balances.ts";

function buildR15Lines(): PayableNoteLine[] {
  return [
    {
      id: "l1",
      lineOrder: 0,
      description: "Línea 1",
      totalRefCents: parseCents("40.00"),
      totalDivisasCents: parseCents("30.00"),
      pendingRefCents: parseCents("40.00"),
    },
    {
      id: "l2",
      lineOrder: 1,
      description: "Línea 2",
      totalRefCents: parseCents("35.00"),
      totalDivisasCents: parseCents("28.00"),
      pendingRefCents: parseCents("35.00"),
    },
    {
      id: "l3",
      lineOrder: 2,
      description: "Línea 3",
      totalRefCents: parseCents("25.00"),
      totalDivisasCents: parseCents("20.00"),
      pendingRefCents: parseCents("25.00"),
    },
  ];
}

describe("7.1 Motor de cálculo de pagos R5, R6, R7, R15 y R16", () => {
  it("R15 Caso A: todo en efectivo $ ($78,00) salda la nota a 0,00 exacto", () => {
    const res = calculatePaymentAllocation({
      lines: buildR15Lines(),
      bcvRate: parseRate("40.00"),
      input: {
        mode: "BY_PRODUCTS",
        cashUsdLineIds: ["l1", "l2", "l3"],
      },
    });

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.totalCashUsdCents, parseCents("78.00"));
    assert.equal(res.totalBsCents, 0n);
    assert.equal(res.totalRefCanceledCents, parseCents("100.00"));
    assert.equal(res.newNotePendingRefCents, 0n);
  });

  it("R15 Caso B: líneas 1 y 2 en efectivo ($58,00) + línea 3 en Bs (1.000,00 Bs @ 40)", () => {
    const res = calculatePaymentAllocation({
      lines: buildR15Lines(),
      bcvRate: parseRate("40.00"),
      input: {
        mode: "BY_PRODUCTS",
        cashUsdLineIds: ["l1", "l2"],
        bsLineIds: ["l3"],
      },
    });

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.totalCashUsdCents, parseCents("58.00"));
    assert.equal(res.totalBsCents, parseCents("1000.00"));
    assert.equal(res.totalRefCanceledCents, parseCents("100.00"));
    assert.equal(res.newNotePendingRefCents, 0n);
  });

  it("R15 Casos C, D y E: abono $50,00 en efectivo, abono 800,00 Bs @ 40 y saldo en Bs @ 42", () => {
    const lines = buildR15Lines();

    // Caso C: abona $50,00 en efectivo por defecto (L1 completa = $30 -> $40 ref; L2 parcial = $20 -> $25 ref)
    const casoC = calculatePaymentAllocation({
      lines,
      bcvRate: parseRate("40.00"),
      input: {
        mode: "BY_AMOUNT",
        cashUsdCents: parseCents("50.00"),
        bsCents: 0n,
      },
    });

    assert.equal(casoC.ok, true);
    if (!casoC.ok) return;
    assert.equal(casoC.totalRefCanceledCents, parseCents("65.00"));
    assert.equal(casoC.newNotePendingRefCents, parseCents("35.00"));

    const appL1 = casoC.lineApplications.find((a) => a.deliveryNoteItemId === "l1");
    const appL2 = casoC.lineApplications.find((a) => a.deliveryNoteItemId === "l2");
    assert.equal(appL1?.newPendingRefCents, 0n);
    assert.equal(appL2?.newPendingRefCents, parseCents("10.00"));

    // Actualizamos saldos tras Caso C para aplicar Caso D
    const linesAfterC: PayableNoteLine[] = lines.map((l) => {
      const app = casoC.lineApplications.find((a) => a.deliveryNoteItemId === l.id);
      return app ? { ...l, pendingRefCents: app.newPendingRefCents } : l;
    });

    // Caso D: abona 800,00 Bs @ 40 -> cancela $20,00 ref -> saldo = $15,00 ref
    const casoD = calculatePaymentAllocation({
      lines: linesAfterC,
      bcvRate: parseRate("40.00"),
      input: {
        mode: "BY_AMOUNT",
        cashUsdCents: 0n,
        bsCents: parseCents("800.00"),
      },
    });

    assert.equal(casoD.ok, true);
    if (!casoD.ok) return;
    assert.equal(casoD.totalRefCanceledByBsCents, parseCents("20.00"));
    assert.equal(casoD.newNotePendingRefCents, parseCents("15.00"));

    // Caso E: cobrar el saldo de $15,00 con tasa 42 = 630,00 Bs
    const bsToClearCasoE = convertRefCentsToBsCents(
      casoD.newNotePendingRefCents,
      parseRate("42.00")
    );
    assert.equal(bsToClearCasoE, parseCents("630.00"));
  });

  it("permite elegir manualmente las líneas que cubre el efectivo en modo por monto (R6)", () => {
    const res = calculatePaymentAllocation({
      lines: buildR15Lines(),
      bcvRate: parseRate("40.00"),
      input: {
        mode: "BY_AMOUNT",
        cashUsdCents: parseCents("20.00"),
        bsCents: 0n,
        selectedCashLineIds: ["l3"],
      },
    });

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.lineApplications.length, 1);
    assert.equal(res.lineApplications[0].deliveryNoteItemId, "l3");
    assert.equal(res.lineApplications[0].newPendingRefCents, 0n);
    assert.equal(res.newNotePendingRefCents, parseCents("75.00"));
  });

  it("calcula el saldo restante en divisas sumando la equivalencia de cada línea", () => {
    const res = calculatePaymentAllocation({
      lines: buildR15Lines(),
      bcvRate: parseRate("40.00"),
      input: {
        mode: "BY_PRODUCTS",
        cashUsdLineIds: ["l1"],
      },
    });

    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.newNotePendingRefCents, parseCents("60.00"));
    assert.equal(res.newNotePendingDivisasCents, parseCents("48.00"));
  });

  it("rechaza sobrepagos en efectivo $ o en Bs. (R18)", () => {
    const overCash = calculatePaymentAllocation({
      lines: buildR15Lines(),
      bcvRate: parseRate("40.00"),
      input: {
        mode: "BY_AMOUNT",
        cashUsdCents: parseCents("78.01"),
        bsCents: 0n,
      },
    });
    assert.equal(overCash.ok, false);

    const overBs = calculatePaymentAllocation({
      lines: buildR15Lines(),
      bcvRate: parseRate("40.00"),
      input: {
        mode: "BY_AMOUNT",
        cashUsdCents: 0n,
        bsCents: parseCents("4000.01"),
      },
    });
    assert.equal(overBs.ok, false);
  });

  it("suma el saldo pendiente en divisas línea por línea con su factor propio (5.6)", () => {
    // Tras R15 Caso C: L1 = 0, L2 = $10,00 ref (sobre 35/28 = factor 0.80 -> $8,00), L3 = $25,00 ref (sobre 25/20 -> $20,00)
    const pendingDivisas = sumPendingDivisasNumber([
      { totalRef: "40.00", totalDivisas: "30.00", pendingRefBalance: "0.00" },
      { totalRef: "35.00", totalDivisas: "28.00", pendingRefBalance: "10.00" },
      { totalRef: "25.00", totalDivisas: "20.00", pendingRefBalance: "25.00" },
    ]);
    assert.equal(pendingDivisas, 28);
  });
});
