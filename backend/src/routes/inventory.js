import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { query, getClient } from "../db/pool.js";

const router = Router();
router.use(requireAuth);

/* ───────────────────── REFERENCE DATA ───────────────────── */

const UNITS = ["kg", "L", "g", "mL", "pcs", "packets", "boxes", "bags", "bottles", "cartons", "tins", "rolls"];

const STOCK_CATEGORIES = [
  { key: "coffee-tea", label: "Coffee & Tea", items: [
    { name: "Coffee Beans (House Blend)", unit: "kg", guidance: "Whole beans — weigh in kg" },
    { name: "Coffee Beans (Single Origin)", unit: "kg", guidance: "Specialty single-origin beans — weigh in kg" },
    { name: "Coffee Beans (Decaf)", unit: "kg", guidance: "Decaffeinated beans — weigh in kg" },
    { name: "Ground Coffee", unit: "kg", guidance: "Pre-ground coffee if used — weigh in kg" },
    { name: "Tea Bags (Black)", unit: "pcs", guidance: "Count individual tea bags or boxes" },
    { name: "Tea Bags (Green)", unit: "pcs", guidance: "Count individual tea bags" },
    { name: "Tea Bags (Herbal)", unit: "pcs", guidance: "Count individual tea bags" },
    { name: "Loose Leaf Tea", unit: "g", guidance: "Weigh in grams" },
    { name: "Chai Mix / Powder", unit: "kg", guidance: "Chai latte powder or concentrate — weigh in kg" },
    { name: "Hot Chocolate Powder", unit: "kg", guidance: "Drinking chocolate / cocoa mix — weigh in kg" },
    { name: "Matcha Powder", unit: "g", guidance: "Pure matcha — weigh in grams" },
  ]},
  { key: "milk-dairy", label: "Milk & Dairy", items: [
    { name: "Full Cream Milk", unit: "L", guidance: "Measure in litres" },
    { name: "Skim Milk", unit: "L", guidance: "Measure in litres" },
    { name: "Oat Milk", unit: "L", guidance: "Most popular alternative — measure in litres" },
    { name: "Soy Milk", unit: "L", guidance: "Measure in litres" },
    { name: "Almond Milk", unit: "L", guidance: "Measure in litres" },
    { name: "Coconut Milk", unit: "L", guidance: "Measure in litres" },
    { name: "Lactose Free Milk", unit: "L", guidance: "Measure in litres" },
    { name: "Cream / Thickened Cream", unit: "L", guidance: "Measure in litres" },
    { name: "Butter", unit: "kg", guidance: "Weigh in kg" },
    { name: "Cheese", unit: "kg", guidance: "Weigh in kg" },
  ]},
  { key: "sweeteners-syrups", label: "Sweeteners & Syrups", items: [
    { name: "White Sugar", unit: "kg", guidance: "Weigh in kg" },
    { name: "Raw Sugar", unit: "kg", guidance: "Weigh in kg" },
    { name: "Sugar Sachets", unit: "pcs", guidance: "Count pieces" },
    { name: "Honey", unit: "kg", guidance: "Weigh in kg" },
    { name: "Vanilla Syrup", unit: "L", guidance: "Measure in litres" },
    { name: "Caramel Syrup", unit: "L", guidance: "Measure in litres" },
    { name: "Hazelnut Syrup", unit: "L", guidance: "Measure in litres" },
    { name: "Chocolate Syrup", unit: "L", guidance: "Measure in litres" },
  ]},
  { key: "food-ingredients", label: "Food Ingredients", items: [
    { name: "Bread (Loaves)", unit: "pcs", guidance: "Count whole loaves" },
    { name: "Croissants (Frozen)", unit: "pcs", guidance: "Count frozen croissants" },
    { name: "Eggs", unit: "pcs", guidance: "Count individual eggs" },
    { name: "Bacon", unit: "kg", guidance: "Weigh in kg" },
    { name: "Avocados", unit: "pcs", guidance: "Count whole avocados" },
    { name: "Tomatoes", unit: "kg", guidance: "Weigh in kg" },
    { name: "Lettuce / Salad Mix", unit: "kg", guidance: "Weigh in kg" },
    { name: "Banana", unit: "pcs", guidance: "Count bananas" },
  ]},
  { key: "beverages", label: "Beverages (Bottled/Canned)", items: [
    { name: "Water Bottles", unit: "pcs", guidance: "Count bottles" },
    { name: "Soft Drinks (Cans)", unit: "pcs", guidance: "Count cans" },
    { name: "Juice (Bottled)", unit: "pcs", guidance: "Count bottles" },
    { name: "Kombucha", unit: "pcs", guidance: "Count bottles" },
  ]},
  { key: "packaging", label: "Packaging & Consumables", items: [
    { name: "Takeaway Cups (Regular 12oz)", unit: "pcs", guidance: "Count cups" },
    { name: "Takeaway Cups (Large 16oz)", unit: "pcs", guidance: "Count cups" },
    { name: "Cup Lids (Regular)", unit: "pcs", guidance: "Count lids" },
    { name: "Cup Lids (Large)", unit: "pcs", guidance: "Count lids" },
    { name: "Paper Bags", unit: "pcs", guidance: "Count bags" },
    { name: "Takeaway Containers", unit: "pcs", guidance: "Count containers" },
    { name: "Napkins", unit: "pcs", guidance: "Count napkins or packs" },
    { name: "Straws", unit: "pcs", guidance: "Count straws" },
    { name: "Gloves (Disposable)", unit: "pcs", guidance: "Count gloves or boxes (100/box)" },
  ]},
  { key: "cleaning", label: "Cleaning & Hygiene", items: [
    { name: "Dish Soap / Detergent", unit: "L", guidance: "Measure in litres" },
    { name: "Surface Sanitiser", unit: "L", guidance: "Measure in litres" },
    { name: "Hand Soap", unit: "L", guidance: "Measure in litres" },
    { name: "Sponges / Scourers", unit: "pcs", guidance: "Count pieces" },
    { name: "Bin Liners", unit: "pcs", guidance: "Count bags or rolls" },
    { name: "Paper Towels", unit: "rolls", guidance: "Count rolls" },
  ]},
];

const ALL_CATEGORY_KEYS = new Set(STOCK_CATEGORIES.map((c) => c.key));

const STOCK_IN_REASONS = [
  { key: "supplier-delivery", label: "Supplier Delivery" },
  { key: "transfer-in", label: "Transfer from Another Branch" },
  { key: "return", label: "Customer Return" },
  { key: "adjustment", label: "Stock Count Adjustment" },
  { key: "other-in", label: "Other" },
];
const STOCK_OUT_REASONS = [
  { key: "daily-usage", label: "Daily Usage / Consumption" },
  { key: "waste-spoilage", label: "Waste / Spoilage" },
  { key: "breakage", label: "Breakage / Damage" },
  { key: "transfer-out", label: "Transfer to Another Branch" },
  { key: "theft-loss", label: "Theft / Loss" },
  { key: "adjustment", label: "Stock Count Adjustment" },
  { key: "other-out", label: "Other" },
];

function computeStatus(currentStock, minStock) {
  if (currentStock <= 0) return "out-of-stock";
  if (minStock > 0 && currentStock <= minStock * 0.5) return "critical";
  if (minStock > 0 && currentStock <= minStock) return "low";
  return "ok";
}

function mapItem(row) {
  const cs = parseFloat(row.current_stock);
  const ms = parseFloat(row.min_stock);
  return {
    id: row.id, name: row.name, unit: row.unit, category: row.category,
    currentStock: cs, minStock: ms,
    costPerUnit: parseFloat(row.cost_per_unit), supplier: row.supplier || "",
    notes: row.notes || "", status: computeStatus(cs, ms),
    lastStockIn: row.last_stock_in ? row.last_stock_in.toISOString().slice(0, 10) : null,
    lastStockOut: row.last_stock_out ? row.last_stock_out.toISOString().slice(0, 10) : null,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function mapTxn(row) {
  return {
    id: row.id, itemId: row.item_id, itemName: row.item_name, type: row.type,
    quantity: parseFloat(row.quantity), unit: row.unit,
    previousStock: parseFloat(row.previous_stock), newStock: parseFloat(row.new_stock),
    costPerUnit: parseFloat(row.cost_per_unit), totalCost: parseFloat(row.total_cost),
    reason: row.reason || "", date: row.date.toISOString().slice(0, 10),
    notes: row.notes || "", active: row.active, createdAt: row.created_at,
  };
}

/* ───────────────────── ROUTES ───────────────────── */

router.get("/categories", (_req, res) => {
  res.json({ categories: STOCK_CATEGORIES, units: UNITS, stockInReasons: STOCK_IN_REASONS, stockOutReasons: STOCK_OUT_REASONS });
});

router.get("/items", async (req, res) => {
  try {
    const { category, status, search } = req.query;
    let sql = "SELECT * FROM inventory_items WHERE active = TRUE";
    const params = [];
    if (category) { params.push(category); sql += ` AND category = $${params.length}`; }
    if (search) { params.push(`%${search.toLowerCase()}%`); sql += ` AND (lower(name) LIKE $${params.length} OR lower(supplier) LIKE $${params.length})`; }
    sql += " ORDER BY name";

    let { rows } = await query(sql, params);
    let items = rows.map(mapItem);
    if (status) items = items.filter((i) => i.status === status);
    res.json(items);
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.get("/items/:id", async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM inventory_items WHERE id = $1 AND active = TRUE", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Item not found." });
    res.json(mapItem(rows[0]));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.post("/items", async (req, res) => {
  const { name, unit, category, currentStock, minStock, costPerUnit, supplier, notes } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: "name is required." });
  if (!unit || !UNITS.includes(unit)) return res.status(400).json({ error: `unit must be one of: ${UNITS.join(", ")}` });
  if (!category || !ALL_CATEGORY_KEYS.has(category)) return res.status(400).json({ error: "Invalid category." });

  try {
    const dup = await query("SELECT id FROM inventory_items WHERE lower(name) = $1 AND active = TRUE", [name.trim().toLowerCase()]);
    if (dup.rows.length) return res.status(409).json({ error: "An item with this name already exists." });

    const { rows } = await query(`
      INSERT INTO inventory_items (name, unit, category, current_stock, min_stock, cost_per_unit, supplier, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [name.trim().slice(0, 200), unit, category,
        Math.round((currentStock || 0) * 1000) / 1000, Math.round((minStock || 0) * 1000) / 1000,
        Math.round((costPerUnit || 0) * 100) / 100, (supplier || "").slice(0, 200), (notes || "").slice(0, 500)]
    );
    res.status(201).json(mapItem(rows[0]));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.put("/items/:id", async (req, res) => {
  try {
    const { rows: existing } = await query("SELECT * FROM inventory_items WHERE id = $1 AND active = TRUE", [req.params.id]);
    if (!existing.length) return res.status(404).json({ error: "Item not found." });

    const { name, unit, category, minStock, costPerUnit, supplier, notes } = req.body;
    if (name && name.trim().toLowerCase() !== existing[0].name.toLowerCase()) {
      const dup = await query("SELECT id FROM inventory_items WHERE lower(name) = $1 AND active = TRUE AND id != $2", [name.trim().toLowerCase(), req.params.id]);
      if (dup.rows.length) return res.status(409).json({ error: "An item with this name already exists." });
    }

    const { rows } = await query(`
      UPDATE inventory_items SET
        name = COALESCE($2, name), unit = COALESCE($3, unit), category = COALESCE($4, category),
        min_stock = COALESCE($5, min_stock), cost_per_unit = COALESCE($6, cost_per_unit),
        supplier = COALESCE($7, supplier), notes = COALESCE($8, notes)
      WHERE id = $1 RETURNING *`,
      [req.params.id, name?.trim()?.slice(0, 200),
        unit && UNITS.includes(unit) ? unit : null,
        category && ALL_CATEGORY_KEYS.has(category) ? category : null,
        minStock !== undefined ? Math.round(minStock * 1000) / 1000 : null,
        costPerUnit !== undefined ? Math.round(costPerUnit * 100) / 100 : null,
        supplier !== undefined ? supplier.slice(0, 200) : null,
        notes !== undefined ? notes.slice(0, 500) : null]
    );
    res.json(mapItem(rows[0]));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.delete("/items/:id", async (req, res) => {
  try {
    const result = await query("UPDATE inventory_items SET active = FALSE WHERE id = $1 AND active = TRUE", [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Item not found." });
    res.json({ success: true });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

/* ───────────── TRANSACTIONS ───────────── */

router.post("/transactions", async (req, res) => {
  const { itemId, type, quantity: rawQty, date, reason, costPerUnit: rawCpu, notes } = req.body;
  if (!itemId) return res.status(400).json({ error: "itemId is required." });
  if (!type || !["stock-in", "stock-out"].includes(type)) return res.status(400).json({ error: "type must be 'stock-in' or 'stock-out'." });
  if (!rawQty || typeof rawQty !== "number" || rawQty <= 0) return res.status(400).json({ error: "quantity must be a positive number." });
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: "date must be YYYY-MM-DD." });

  const client = await getClient();
  try {
    await client.query("BEGIN");
    const { rows: itemRows } = await client.query("SELECT * FROM inventory_items WHERE id = $1 AND active = TRUE FOR UPDATE", [itemId]);
    if (!itemRows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Item not found." }); }

    const item = itemRows[0];
    const qty = Math.round(rawQty * 1000) / 1000;
    const currentStock = parseFloat(item.current_stock);
    let newStock;

    if (type === "stock-in") {
      newStock = Math.round((currentStock + qty) * 1000) / 1000;
    } else {
      if (qty > currentStock) { await client.query("ROLLBACK"); return res.status(400).json({ error: `Cannot take out ${qty}${item.unit}. Only ${currentStock}${item.unit} available.` }); }
      newStock = Math.round((currentStock - qty) * 1000) / 1000;
    }

    const cpu = rawCpu !== undefined ? Math.round(rawCpu * 100) / 100 : parseFloat(item.cost_per_unit);
    const totalCost = Math.round(cpu * qty * 100) / 100;

    const { rows: txnRows } = await client.query(`
      INSERT INTO inventory_transactions (item_id, item_name, type, quantity, unit, previous_stock, new_stock, cost_per_unit, total_cost, reason, date, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [itemId, item.name, type, qty, item.unit, currentStock, newStock, cpu, totalCost, reason || "", date, (notes || "").slice(0, 500)]
    );

    if (type === "stock-in" && rawCpu !== undefined) {
      await client.query("UPDATE inventory_items SET current_stock = $2, last_stock_in = $3, cost_per_unit = $4 WHERE id = $1", [itemId, newStock, date, cpu]);
    } else if (type === "stock-in") {
      await client.query("UPDATE inventory_items SET current_stock = $2, last_stock_in = $3 WHERE id = $1", [itemId, newStock, date]);
    } else {
      await client.query("UPDATE inventory_items SET current_stock = $2, last_stock_out = $3 WHERE id = $1", [itemId, newStock, date]);
    }

    await client.query("COMMIT");
    res.status(201).json(mapTxn(txnRows[0]));
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  } finally { client.release(); }
});

router.get("/transactions", async (req, res) => {
  try {
    const { itemId, type, from, to, reason } = req.query;
    let sql = "SELECT * FROM inventory_transactions WHERE active = TRUE";
    const params = [];
    if (itemId) { params.push(itemId); sql += ` AND item_id = $${params.length}`; }
    if (type) { params.push(type); sql += ` AND type = $${params.length}`; }
    if (from) { params.push(from); sql += ` AND date >= $${params.length}`; }
    if (to) { params.push(to); sql += ` AND date <= $${params.length}`; }
    if (reason) { params.push(reason); sql += ` AND reason = $${params.length}`; }
    sql += " ORDER BY date DESC, created_at DESC";

    const { rows } = await query(sql, params);
    res.json(rows.map(mapTxn));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.delete("/transactions/:id", async (req, res) => {
  const client = await getClient();
  try {
    await client.query("BEGIN");
    const { rows: txnRows } = await client.query("SELECT * FROM inventory_transactions WHERE id = $1 AND active = TRUE", [req.params.id]);
    if (!txnRows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Transaction not found." }); }
    const txn = txnRows[0];

    const { rows: itemRows } = await client.query("SELECT * FROM inventory_items WHERE id = $1 FOR UPDATE", [txn.item_id]);
    if (!itemRows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Related item not found." }); }

    const currentStock = parseFloat(itemRows[0].current_stock);
    const qty = parseFloat(txn.quantity);
    let newStock;
    if (txn.type === "stock-in") {
      newStock = Math.round((currentStock - qty) * 1000) / 1000;
      if (newStock < 0) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Cannot reverse — would result in negative stock." }); }
    } else {
      newStock = Math.round((currentStock + qty) * 1000) / 1000;
    }

    await client.query("UPDATE inventory_items SET current_stock = $2 WHERE id = $1", [txn.item_id, newStock]);
    await client.query("UPDATE inventory_transactions SET active = FALSE WHERE id = $1", [req.params.id]);
    await client.query("COMMIT");
    res.json({ success: true, newStock });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  } finally { client.release(); }
});

router.get("/summary", async (_req, res) => {
  try {
    const { rows: items } = await query("SELECT * FROM inventory_items WHERE active = TRUE");
    const mapped = items.map(mapItem);
    const today = new Date().toISOString().slice(0, 10);
    const { rows: todayTxns } = await query("SELECT * FROM inventory_transactions WHERE active = TRUE AND date = $1", [today]);

    const statusCounts = { "out-of-stock": 0, critical: 0, low: 0, ok: 0 };
    let totalValue = 0;
    for (const i of mapped) { statusCounts[i.status]++; totalValue += i.currentStock * i.costPerUnit; }

    const todayIn = todayTxns.filter((t) => t.type === "stock-in").reduce((s, t) => s + parseFloat(t.total_cost), 0);
    const todayOut = todayTxns.filter((t) => t.type === "stock-out").reduce((s, t) => s + parseFloat(t.total_cost), 0);

    res.json({
      totalItems: items.length, statusCounts,
      totalValue: Math.round(totalValue * 100) / 100,
      today: { stockInValue: Math.round(todayIn * 100) / 100, stockOutValue: Math.round(todayOut * 100) / 100, transactions: todayTxns.length },
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

export default router;
