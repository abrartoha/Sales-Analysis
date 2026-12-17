import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  hourlySales,
  weeklyRevenue,
  monthlyRevenue,
  dailySales,
  products,
  inventory,
  customers,
  customerGrowth,
  aiInsights,
  alerts,
  salesPredictions,
  invoices,
  branches,
  campaigns,
} from "../db/mockStore.js";

const router = Router();

// All routes below require a valid access token
router.use(requireAuth);

router.get("/sales/hourly", (_req, res) => res.json(hourlySales));
router.get("/sales/weekly", (_req, res) => res.json(weeklyRevenue));
router.get("/sales/monthly", (_req, res) => res.json(monthlyRevenue));
router.get("/sales/daily", (_req, res) => res.json(dailySales));
router.get("/sales/predictions", (_req, res) => res.json(salesPredictions));

router.get("/products", (_req, res) => res.json(products));
router.get("/inventory", (_req, res) => res.json(inventory));
router.get("/customers", (_req, res) => res.json(customers));
router.get("/customers/growth", (_req, res) => res.json(customerGrowth));
router.get("/ai-insights", (_req, res) => res.json(aiInsights));
router.get("/alerts", (_req, res) => res.json(alerts));
router.get("/invoices", (_req, res) => res.json(invoices));
router.get("/branches", (_req, res) => res.json(branches));
router.get("/campaigns", (_req, res) => res.json(campaigns));

// Dashboard summary endpoint
router.get("/dashboard", (_req, res) => {
  const totalRevenue = weeklyRevenue.reduce((s, d) => s + d.revenue, 0);
  const totalOrders = weeklyRevenue.reduce((s, d) => s + d.orders, 0);
  const criticalAlerts = alerts.filter((a) => a.type === "critical" && !a.read).length;
  const lowStockItems = inventory.filter((i) => i.status !== "ok").length;

  res.json({
    totalRevenue,
    totalOrders,
    criticalAlerts,
    lowStockItems,
    topProduct: products[0],
  });
});

export default router;
