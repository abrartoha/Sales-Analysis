-- A voided invoice no longer reserves its number: the same supplier invoice
-- can be entered again after a mistaken entry has been deleted.
DROP INDEX IF EXISTS idx_invoices_supplier_number;
CREATE UNIQUE INDEX idx_invoices_supplier_number
  ON invoices (lower(supplier), lower(invoice_number)) WHERE status <> 'void';
