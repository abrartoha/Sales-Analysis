-- Supplier invoices are now expenses of the period they are raised in
-- (accrual accounting). Until this migration an invoice reached the ledger
-- only when it was paid, dated on the payment day, so a month's profit
-- depended on when its bills happened to be settled and the month in progress
-- always looked better than it would turn out.

-- Paid invoices already have a ledger entry: move it to the issue date.
UPDATE finance_entries f
SET date = i.issue_date
FROM invoices i
WHERE f.source = 'invoice'
  AND f.source_ref = i.id::text
  AND i.status = 'paid'
  AND f.date IS DISTINCT FROM i.issue_date;

-- Unpaid invoices get the entry they did not have (or get back the one that
-- was retired when a payment was reversed).
INSERT INTO finance_entries
  (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, source, source_ref, active)
SELECT 'expense', i.category, i.subcategory, left(i.supplier || ' — invoice ' || i.invoice_number, 500),
       i.amount, i.issue_date, 'one-time', i.gst_included, TRUE, 'invoice', i.id::text, TRUE
FROM invoices i
WHERE i.status = 'pending'
ON CONFLICT (source, source_ref) WHERE source_ref IS NOT NULL
DO UPDATE SET amount = EXCLUDED.amount, date = EXCLUDED.date, category = EXCLUDED.category,
              subcategory = EXCLUDED.subcategory, description = EXCLUDED.description,
              gst_included = EXCLUDED.gst_included, active = TRUE;
