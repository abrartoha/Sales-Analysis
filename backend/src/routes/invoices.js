/**
 * Supplier invoices (bills to pay).
 *
 *   GET    /api/invoices?status=&search=
 *   POST   /api/invoices
 *   PUT    /api/invoices/:id            edit an unpaid invoice
 *   POST   /api/invoices/:id/pay        mark paid and post the expense to the ledger
 *   POST   /api/invoices/:id/reopen     undo a payment
 *   DELETE /api/invoices/:id            void
 *
 * "overdue" is derived: an unpaid invoice past its due date.
 */
import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { dateString, idParams, money, optionalText, requiredText, validate } from "../middleware/validate.js";
import { EXPENSE_CATEGORIES, categoryLabel, isValidCategory } from "../data/financeCategories.js";
import { addDays, startOfMonth, today } from "../utils/dates.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";
import { round2 } from "../utils/money.js";

const router = Router();
router.use(requireAuth);

const listQuery = z.object({
  status: z.enum(["all", "pending", "overdue", "paid"]).default("all"),
  search: z.string().trim().max(100).optional(),
});

const invoiceBody = z
  .object({
    supplier: requiredText(200, "supplier"),
    invoiceNumber: optionalText(40),
    description: optionalText(500),
    category: z.string().trim().default("cogs"),
    subcategory: z.string().trim().default("food-ingredients"),
    amount: money.refine((value) => value > 0, "amount must be greater than zero"),
    gstIncluded: z.boolean().default(true),
    issueDate: dateString.optional(),
    dueDate: dateString.optional(),
    notes: optionalText(1000),
  })
  .refine((body) => isValidCategory("expense", body.category, body.subcategory), {
    message: "category and subcategory must be a valid expense classification",
    path: ["category"],
  });

const payBody = z.object({ paidOn: dateString.optional() });

function mapInvoice(row, reference = today()) {
  const overdue = row.status === "pending" && row.due_date < reference;
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    supplier: row.supplier,
    description: row.description || "",
    category: row.category,
    subcategory: row.subcategory,
    categoryLabel: categoryLabel("expense", row.category, row.subcategory),
    amount: row.amount,
    gstIncluded: row.gst_included,
    gstAmount: row.gst_included ? round2(row.amount / 11) : 0,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    status: overdue ? "overdue" : row.status,
    paidOn: row.paid_on,
    notes: row.notes || "",
    createdAt: row.created_at,
  };
}

/** Resolve dates and check they are coherent. Payment terms default to 14 days. */
function resolveDates(body) {
  const issueDate = body.issueDate ?? today();
  const dueDate = body.dueDate ?? addDays(issueDate, 14);
  if (dueDate < issueDate) throw badRequest("dueDate must be on or after issueDate.");
  return { issueDate, dueDate };
}

router.get("/categories", (_req, res) => {
  res.json(
    EXPENSE_CATEGORIES.map((category) => ({
      key: category.key,
      label: category.label,
      subcategories: category.subcategories.map((sub) => ({ key: sub.key, label: sub.label })),
    })),
  );
});

router.get("/", validate({ query: listQuery }), async (req, res) => {
  const { status, search } = req.valid.query;
  const reference = today();
  const params = [];
  let sql = "SELECT * FROM invoices WHERE status <> 'void'";
  if (search) {
    params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`);
    sql += ` AND (supplier ILIKE $${params.length} OR invoice_number ILIKE $${params.length} OR description ILIKE $${params.length})`;
  }
  sql += " ORDER BY (status = 'pending') DESC, due_date ASC, created_at DESC";

  const { rows } = await query(sql, params);
  const all = rows.map((row) => mapInvoice(row, reference));
  const invoices = status === "all" ? all : all.filter((invoice) => invoice.status === status);

  const sum = (list) => round2(list.reduce((total, invoice) => total + invoice.amount, 0));
  const monthStart = startOfMonth(reference);
  res.json({
    invoices,
    summary: {
      total: all.length,
      pendingCount: all.filter((invoice) => invoice.status === "pending").length,
      pendingAmount: sum(all.filter((invoice) => invoice.status === "pending")),
      overdueCount: all.filter((invoice) => invoice.status === "overdue").length,
      overdueAmount: sum(all.filter((invoice) => invoice.status === "overdue")),
      paidThisMonth: sum(all.filter((invoice) => invoice.status === "paid" && invoice.paidOn >= monthStart)),
      dueNext7Days: sum(
        all.filter((invoice) => invoice.status === "pending" && invoice.dueDate <= addDays(reference, 7)),
      ),
    },
  });
});

router.post("/", validate({ body: invoiceBody }), async (req, res) => {
  const body = req.valid.body;
  const { issueDate, dueDate } = resolveDates(body);

  let invoiceNumber = body.invoiceNumber;
  if (!invoiceNumber) {
    const sequence = await query("SELECT nextval('invoice_reference_seq') AS n");
    invoiceNumber = `BILL-${String(sequence.rows[0].n).padStart(5, "0")}`;
  }

  const duplicate = await query(
    "SELECT 1 FROM invoices WHERE lower(supplier) = lower($1) AND lower(invoice_number) = lower($2) AND status <> 'void'",
    [body.supplier, invoiceNumber],
  );
  if (duplicate.rows.length)
    throw conflict("That invoice number has already been recorded for this supplier.");

  const { rows } = await query(
    `INSERT INTO invoices (invoice_number, supplier, description, category, subcategory, amount, gst_included, issue_date, due_date, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [
      invoiceNumber,
      body.supplier,
      body.description,
      body.category,
      body.subcategory,
      body.amount,
      body.gstIncluded,
      issueDate,
      dueDate,
      body.notes,
    ],
  );
  res.status(201).json(mapInvoice(rows[0]));
});

router.put("/:id", validate({ params: idParams, body: invoiceBody }), async (req, res) => {
  const { id } = req.valid.params;
  const body = req.valid.body;
  const { issueDate, dueDate } = resolveDates(body);

  const existing = await query(
    "SELECT status, invoice_number FROM invoices WHERE id = $1 AND status <> 'void'",
    [id],
  );
  if (!existing.rows.length) throw notFound("Invoice not found.");
  if (existing.rows[0].status === "paid")
    throw conflict("Paid invoices cannot be edited. Reopen the invoice first.");

  const { rows } = await query(
    `UPDATE invoices
     SET supplier = $2, invoice_number = $3, description = $4, category = $5, subcategory = $6, amount = $7,
         gst_included = $8, issue_date = $9, due_date = $10, notes = $11
     WHERE id = $1 RETURNING *`,
    [
      id,
      body.supplier,
      body.invoiceNumber ?? existing.rows[0].invoice_number,
      body.description,
      body.category,
      body.subcategory,
      body.amount,
      body.gstIncluded,
      issueDate,
      dueDate,
      body.notes,
    ],
  );
  res.json(mapInvoice(rows[0]));
});

router.post("/:id/pay", validate({ params: idParams, body: payBody }), async (req, res) => {
  const { id } = req.valid.params;
  const paidOn = req.valid.body.paidOn ?? today();
  if (paidOn > today()) throw badRequest("paidOn cannot be in the future.");

  const invoice = await withTransaction(async (client) => {
    const { rows } = await client.query(
      "SELECT * FROM invoices WHERE id = $1 AND status <> 'void' FOR UPDATE",
      [id],
    );
    if (!rows.length) throw notFound("Invoice not found.");
    if (rows[0].status === "paid") throw conflict("This invoice has already been paid.");
    const current = rows[0];

    const updated = await client.query(
      "UPDATE invoices SET status = 'paid', paid_on = $2 WHERE id = $1 RETURNING *",
      [id, paidOn],
    );

    // Paying a bill is what puts the expense in the profit and loss.
    await client.query(
      `INSERT INTO finance_entries
         (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, source, source_ref, active)
       VALUES ('expense', $1, $2, $3, $4, $5, 'one-time', $6, TRUE, 'invoice', $7, TRUE)
       ON CONFLICT (source, source_ref) WHERE source_ref IS NOT NULL
       DO UPDATE SET amount = EXCLUDED.amount, date = EXCLUDED.date, category = EXCLUDED.category,
                     subcategory = EXCLUDED.subcategory, description = EXCLUDED.description,
                     gst_included = EXCLUDED.gst_included, active = TRUE`,
      [
        current.category,
        current.subcategory,
        `${current.supplier} — invoice ${current.invoice_number}`.slice(0, 500),
        current.amount,
        paidOn,
        current.gst_included,
        id,
      ],
    );
    return updated.rows[0];
  });

  res.json(mapInvoice(invoice));
});

/** Remove the ledger entry that paying (or previously paying) an invoice created. */
async function retireLedgerEntry(client, invoiceId) {
  await client.query(
    "UPDATE finance_entries SET active = FALSE WHERE source = 'invoice' AND source_ref = $1 AND active",
    [invoiceId],
  );
}

router.post("/:id/reopen", validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params;
  const invoice = await withTransaction(async (client) => {
    const { rows } = await client.query(
      "UPDATE invoices SET status = 'pending', paid_on = NULL WHERE id = $1 AND status = 'paid' RETURNING *",
      [id],
    );
    if (!rows.length) throw notFound("No paid invoice with that id.");
    await retireLedgerEntry(client, id);
    return rows[0];
  });
  res.json(mapInvoice(invoice));
});

router.delete("/:id", validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params;
  await withTransaction(async (client) => {
    const { rowCount } = await client.query(
      "UPDATE invoices SET status = 'void', paid_on = NULL WHERE id = $1 AND status <> 'void'",
      [id],
    );
    if (!rowCount) throw notFound("Invoice not found.");
    await retireLedgerEntry(client, id);
  });
  res.json({ success: true });
});

export default router;
