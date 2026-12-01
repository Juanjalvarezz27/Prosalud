import test from "node:test";
import assert from "node:assert/strict";
import { getQuoteValidityStatus } from "../src/lib/quotes/validity.ts";
import { parseQuoteListFilters } from "../src/lib/quotes/queries.ts";

test("5.2 Cálculo de vigencia de cotización (R3, R17, S3)", () => {
  // Simulamos "ahora" = 2026-12-01 12:00:00 (hora Caracas)
  const now = new Date("2026-12-01T16:00:00.000Z");

  // Cotización creada el mismo día (Día 0) -> Vence en 7 días
  const quoteDay0 = new Date("2026-12-01T14:00:00.000Z");
  const status0 = getQuoteValidityStatus(quoteDay0, null, now);
  assert.equal(status0.isValid, true);
  assert.equal(status0.daysRemaining, 7);
  assert.equal(status0.label, "Vence en 7 días");
  assert.equal(status0.badgeVariant, "success");

  // Cotización creada 1 día antes (Día 1 transcurrido) -> Vence en 6 días
  const quoteDay1 = new Date("2026-11-30T14:00:00.000Z");
  const status1 = getQuoteValidityStatus(quoteDay1, null, now);
  assert.equal(status1.isValid, true);
  assert.equal(status1.daysRemaining, 6);
  assert.equal(status1.label, "Vence en 6 días");
  assert.equal(status1.badgeVariant, "success");

  // Cotización creada 2 días antes -> Vence en 5 días
  const quoteDay2 = new Date("2026-11-29T14:00:00.000Z");
  const status2 = getQuoteValidityStatus(quoteDay2, null, now);
  assert.equal(status2.isValid, true);
  assert.equal(status2.daysRemaining, 5);
  assert.equal(status2.label, "Vence en 5 días");
  assert.equal(status2.badgeVariant, "success");

  // Cotización creada 6 días antes -> Vence en 1 día
  const quoteDay6 = new Date("2026-11-25T14:00:00.000Z");
  const status6 = getQuoteValidityStatus(quoteDay6, null, now);
  assert.equal(status6.isValid, true);
  assert.equal(status6.daysRemaining, 1);
  assert.equal(status6.label, "Vence en 1 día");
  assert.equal(status6.badgeVariant, "warning");

  // Cotización creada 7 días antes -> Vence hoy (último día válido)
  const quoteDay7 = new Date("2026-11-24T14:00:00.000Z");
  const status7 = getQuoteValidityStatus(quoteDay7, null, now);
  assert.equal(status7.isValid, true);
  assert.equal(status7.daysRemaining, 0);
  assert.equal(status7.label, "Vence hoy");
  assert.equal(status7.badgeVariant, "warning");

  // Cotización creada 8 días antes -> Vencida (debe eliminarse por limpieza perezosa)
  const quoteDay8 = new Date("2026-11-23T14:00:00.000Z");
  const status8 = getQuoteValidityStatus(quoteDay8, null, now);
  assert.equal(status8.isValid, false);
  assert.equal(status8.isExpired, true);
  assert.equal(status8.label, "Vencida");
  assert.equal(status8.badgeVariant, "danger");

  // Cotización convertida en nota de entrega -> No vence, queda permanente vinculada
  const convertedStatus = getQuoteValidityStatus(quoteDay8, new Date("2026-11-28T10:00:00.000Z"), now);
  assert.equal(convertedStatus.isValid, true);
  assert.equal(convertedStatus.isExpired, false);
  assert.equal(convertedStatus.label, "Convertida");
});

test("5.2 Filtros de búsqueda de cotizaciones (R12 / todos ven todas)", () => {
  const parsed = parseQuoteListFilters({
    q: "COT-0012",
    status: "active",
    createdById: "user_1",
    clientId: "client_1",
    date: "2026-12-01",
    page: "2",
    pageSize: "15",
  });

  assert.equal(parsed.filters.q, "COT-0012");
  assert.equal(parsed.filters.status, "active");
  assert.equal(parsed.filters.createdById, "user_1");
  assert.equal(parsed.filters.clientId, "client_1");
  assert.equal(parsed.filters.date, "2026-12-01");
  assert.equal(parsed.pagination.page, 2);
  assert.equal(parsed.pagination.pageSize, 15);
  assert.equal(parsed.where.convertedAt, null);
  assert.equal(parsed.where.createdById, "user_1");
  assert.equal(parsed.where.clientId, "client_1");
  assert.ok(parsed.where.createdAt && typeof parsed.where.createdAt === "object");
  assert.ok(parsed.where.OR && parsed.where.OR.length > 0);

  // Ignora fechas inválidas sin lanzar error
  const parsedInvalidDate = parseQuoteListFilters({ date: "fecha-mala" });
  assert.equal(parsedInvalidDate.filters.date, undefined);
  assert.equal(parsedInvalidDate.where.createdAt, undefined);
});
