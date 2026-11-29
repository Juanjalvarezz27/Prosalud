import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fetchBcvRateWithFallback,
  parseFallbackBcvPayload,
} from "../src/lib/bcv/providers.ts";

describe("2.3 Fuente de respaldo y lógica de fallback BCV", () => {
  it("parsea correctamente la respuesta de open.er-api.com en hora Caracas", () => {
    const quote = parseFallbackBcvPayload({
      result: "success",
      time_last_update_utc: "Sun, 29 Nov 2026 00:02:31 +0000",
      rates: { VES: 928.5454 },
    });

    assert.equal(quote.value, "928.5454");
    // 29 Nov 00:02 UTC equivale a 28 Nov 20:02 en Caracas
    assert.equal(quote.effectiveDate, "2026-11-28");
    assert.equal(quote.provider, "open.er-api.com");
  });

  it("usa el respaldo y lo reporta cuando la fuente principal cae o devuelve datos inválidos", async () => {
    const failingPrimary = (async () =>
      new Response("Bad Gateway", { status: 502 })) as typeof fetch;

    const okFallback = (async () =>
      new Response(
        JSON.stringify({
          time_last_update_utc: "Sun, 29 Nov 2026 00:02:31 +0000",
          rates: { VES: 928.5454 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    const result = await fetchBcvRateWithFallback({
      primaryFetch: failingPrimary,
      fallbackFetch: okFallback,
    });

    assert.equal(result.source, "FALLBACK_API");
    assert.equal(result.fallbackUsed, true);
    assert.match(result.primaryError ?? "", /HTTP 502/);
    assert.equal(result.quote.value, "928.5454");
  });

  it("lanza error combinado si fallan ambas fuentes", async () => {
    const failingPrimary = (async () =>
      new Response("Down", { status: 500 })) as typeof fetch;
    const failingFallback = (async () =>
      new Response(JSON.stringify({ rates: { VES: -1 } }), { status: 200 })) as typeof fetch;

    await assert.rejects(
      () =>
        fetchBcvRateWithFallback({
          primaryFetch: failingPrimary,
          fallbackFetch: failingFallback,
        }),
      /Fallaron ambas fuentes BCV/
    );
  });
});
