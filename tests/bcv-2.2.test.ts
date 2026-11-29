import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fetchPrimaryBcvRate,
  parsePrimaryBcvPayload,
} from "../src/lib/bcv/providers.ts";

describe("2.2 Fuente principal automática BCV", () => {
  it("parsea correctamente la respuesta oficial de ve.dolarapi.com en hora Caracas", () => {
    const quote = parsePrimaryBcvPayload({
      moneda: "USD",
      fuente: "oficial",
      promedio: 926.3592,
      fechaActualizacion: "2026-11-27T00:00:00-04:00",
    });

    assert.equal(quote.value, "926.3592");
    assert.equal(quote.effectiveDate, "2026-11-27");
    assert.equal(quote.provider, "ve.dolarapi.com");
  });

  it("rechaza valores no numéricos, cero o negativos", () => {
    assert.throws(() => parsePrimaryBcvPayload({ promedio: 0 }));
    assert.throws(() => parsePrimaryBcvPayload({ promedio: -10.5 }));
    assert.throws(() => parsePrimaryBcvPayload({ promedio: "abc" }));
    assert.throws(() => parsePrimaryBcvPayload(null));
  });

  it("falla claramente si la fuente principal responde error HTTP", async () => {
    const failingFetch = (async () =>
      new Response("Service Unavailable", { status: 503 })) as typeof fetch;

    await assert.rejects(
      () => fetchPrimaryBcvRate(new Date(), failingFetch),
      /HTTP 503/
    );
  });
});
