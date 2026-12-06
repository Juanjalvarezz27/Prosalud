import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  AUTO_SYNC_ERROR_RETRY_MS,
  AUTO_SYNC_FRESH_RECHECK_MS,
  AUTO_SYNC_OUTDATED_RETRY_MS,
  shouldAttemptAutoBcvSync,
} from "../src/lib/bcv/service.ts";
import {
  checkBcvVariation,
  MAX_BCV_VARIATION_RATIO,
} from "../src/lib/bcv/validation.ts";

describe("2.4 Validación de variación BCV (35% R18)", () => {
  it("usa 35% como umbral máximo de variación", () => {
    assert.equal(MAX_BCV_VARIATION_RATIO, 0.35);
  });

  it("permite variaciones dentro del 35% inclusive", () => {
    const okUp = checkBcvVariation("135.00", "100.00");
    assert.equal(okUp.exceedsThreshold, false);
    assert.equal(okUp.variationPercent, 35);

    const okDown = checkBcvVariation("65.00", "100.00");
    assert.equal(okDown.exceedsThreshold, false);
    assert.equal(okDown.variationPercent, 35);
  });

  it("rechaza variaciones superiores al 35% al alza o a la baja", () => {
    const high = checkBcvVariation("135.01", "100.00");
    assert.equal(high.exceedsThreshold, true);
    assert.equal(high.variationPercent, 35.01);

    const low = checkBcvVariation("64.99", "100.00");
    assert.equal(low.exceedsThreshold, true);
    assert.equal(low.variationPercent, 35.01);
  });

  it("permite el primer registro cuando no existe tasa previa", () => {
    const first = checkBcvVariation("926.3592", null);
    assert.equal(first.exceedsThreshold, false);
    assert.equal(first.previousValue, null);
  });

  it("reintenta rápido tras un fallo y reconsulta periódicamente aunque la tasa esté vigente", () => {
    const now = 1_700_000_000_000;

    // Sin intento previo y desactualizada: sincroniza de inmediato
    assert.equal(
      shouldAttemptAutoBcvSync({
        isOutdatedOrMissing: true,
        targetDate: "2026-12-07",
        nowMs: now,
        lastAttempt: null,
      }),
      true
    );

    // Tras un error: espera solo 30s (no 15 min)
    assert.equal(
      shouldAttemptAutoBcvSync({
        isOutdatedOrMissing: true,
        targetDate: "2026-12-07",
        nowMs: now,
        lastAttempt: { targetDate: "2026-12-07", timestamp: now - 10_000, ok: false },
      }),
      false
    );
    assert.equal(
      shouldAttemptAutoBcvSync({
        isOutdatedOrMissing: true,
        targetDate: "2026-12-07",
        nowMs: now,
        lastAttempt: {
          targetDate: "2026-12-07",
          timestamp: now - AUTO_SYNC_ERROR_RETRY_MS,
          ok: false,
        },
      }),
      true
    );

    // Si sigue desactualizada tras un check exitoso (BCV aún no publica): reintenta a los 2 min
    assert.equal(
      shouldAttemptAutoBcvSync({
        isOutdatedOrMissing: true,
        targetDate: "2026-12-07",
        nowMs: now,
        lastAttempt: {
          targetDate: "2026-12-07",
          timestamp: now - AUTO_SYNC_OUTDATED_RETRY_MS,
          ok: true,
        },
      }),
      true
    );

    // Si ya está vigente: igual reconsulta cada 15 min para capturar actualizaciones del día/siguiente hábil
    assert.equal(
      shouldAttemptAutoBcvSync({
        isOutdatedOrMissing: false,
        targetDate: "2026-12-07",
        nowMs: now,
        lastAttempt: {
          targetDate: "2026-12-07",
          timestamp: now - 5 * 60 * 1000,
          ok: true,
        },
      }),
      false
    );
    assert.equal(
      shouldAttemptAutoBcvSync({
        isOutdatedOrMissing: false,
        targetDate: "2026-12-07",
        nowMs: now,
        lastAttempt: {
          targetDate: "2026-12-07",
          timestamp: now - AUTO_SYNC_FRESH_RECHECK_MS,
          ok: true,
        },
      }),
      true
    );
  });
});
