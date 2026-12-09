-- Índices de rendimiento PostgreSQL para ProSalud (Auditoría [A7])
-- Ejecutar con: npx prisma db execute --config prisma7.config.ts --file prisma/sql/performance-indexes.sql

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Índices parciales para cartera abierta y líneas con saldo pendiente
CREATE INDEX IF NOT EXISTS idx_dn_open_due
  ON "DeliveryNote" ("dueDate", "issuedAt", "sequenceNumber")
  WHERE "status" <> 'VOIDED' AND "pendingRefBalance" > 0;

CREATE INDEX IF NOT EXISTS idx_dni_open_by_note
  ON "DeliveryNoteItem" ("deliveryNoteId")
  WHERE "pendingRefBalance" > 0;

-- Índices GIN trigram para acelerar búsquedas ILIKE '%q%' sin Seq Scan
CREATE INDEX IF NOT EXISTS idx_product_description_trgm
  ON "Product" USING GIN ("description" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_category_name_trgm
  ON "Category" USING GIN ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_client_name_trgm
  ON "Client" USING GIN ("name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_client_rif_trgm
  ON "Client" USING GIN ("rif" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_dn_client_name_trgm
  ON "DeliveryNote" USING GIN ("clientNameSnapshot" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_dn_note_number_trgm
  ON "DeliveryNote" USING GIN ("noteNumber" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_quote_client_name_trgm
  ON "Quote" USING GIN ("clientNameSnapshot" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_quote_number_trgm
  ON "Quote" USING GIN ("quoteNumber" gin_trgm_ops);
