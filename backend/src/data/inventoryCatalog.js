/**
 * Reference data for the stockroom: units of measure, the categories stock is
 * filed under (each with common items to pick from when adding a line), and
 * the reasons a stock movement can carry.
 */
export const UNITS = [
  "kg",
  "L",
  "g",
  "mL",
  "pcs",
  "packets",
  "boxes",
  "bags",
  "bottles",
  "cartons",
  "tins",
  "rolls",
];

export const STOCK_CATEGORIES = [
  {
    key: "coffee-tea",
    label: "Coffee & Tea",
    items: [
      { name: "Coffee Beans (House Blend)", unit: "kg", guidance: "Whole beans — weigh in kg" },
      {
        name: "Coffee Beans (Single Origin)",
        unit: "kg",
        guidance: "Specialty single-origin beans — weigh in kg",
      },
      { name: "Coffee Beans (Decaf)", unit: "kg", guidance: "Decaffeinated beans — weigh in kg" },
      { name: "Ground Coffee", unit: "kg", guidance: "Pre-ground coffee if used — weigh in kg" },
      { name: "Tea Bags (Black)", unit: "pcs", guidance: "Count individual tea bags or boxes" },
      { name: "Tea Bags (Green)", unit: "pcs", guidance: "Count individual tea bags" },
      { name: "Tea Bags (Herbal)", unit: "pcs", guidance: "Count individual tea bags" },
      { name: "Loose Leaf Tea", unit: "g", guidance: "Weigh in grams" },
      { name: "Chai Mix / Powder", unit: "kg", guidance: "Chai latte powder or concentrate — weigh in kg" },
      { name: "Hot Chocolate Powder", unit: "kg", guidance: "Drinking chocolate / cocoa mix — weigh in kg" },
      { name: "Matcha Powder", unit: "g", guidance: "Pure matcha — weigh in grams" },
    ],
  },
  {
    key: "milk-dairy",
    label: "Milk & Dairy",
    items: [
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
    ],
  },
  {
    key: "sweeteners-syrups",
    label: "Sweeteners & Syrups",
    items: [
      { name: "White Sugar", unit: "kg", guidance: "Weigh in kg" },
      { name: "Raw Sugar", unit: "kg", guidance: "Weigh in kg" },
      { name: "Sugar Sachets", unit: "pcs", guidance: "Count pieces" },
      { name: "Honey", unit: "kg", guidance: "Weigh in kg" },
      { name: "Vanilla Syrup", unit: "L", guidance: "Measure in litres" },
      { name: "Caramel Syrup", unit: "L", guidance: "Measure in litres" },
      { name: "Hazelnut Syrup", unit: "L", guidance: "Measure in litres" },
      { name: "Chocolate Syrup", unit: "L", guidance: "Measure in litres" },
    ],
  },
  {
    key: "food-ingredients",
    label: "Food Ingredients",
    items: [
      { name: "Bread (Loaves)", unit: "pcs", guidance: "Count whole loaves" },
      { name: "Croissants (Frozen)", unit: "pcs", guidance: "Count frozen croissants" },
      { name: "Eggs", unit: "pcs", guidance: "Count individual eggs" },
      { name: "Bacon", unit: "kg", guidance: "Weigh in kg" },
      { name: "Avocados", unit: "pcs", guidance: "Count whole avocados" },
      { name: "Tomatoes", unit: "kg", guidance: "Weigh in kg" },
      { name: "Lettuce / Salad Mix", unit: "kg", guidance: "Weigh in kg" },
      { name: "Banana", unit: "pcs", guidance: "Count bananas" },
    ],
  },
  {
    key: "beverages",
    label: "Beverages (Bottled/Canned)",
    items: [
      { name: "Water Bottles", unit: "pcs", guidance: "Count bottles" },
      { name: "Soft Drinks (Cans)", unit: "pcs", guidance: "Count cans" },
      { name: "Juice (Bottled)", unit: "pcs", guidance: "Count bottles" },
      { name: "Kombucha", unit: "pcs", guidance: "Count bottles" },
    ],
  },
  {
    key: "packaging",
    label: "Packaging & Consumables",
    items: [
      { name: "Takeaway Cups (Regular 12oz)", unit: "pcs", guidance: "Count cups" },
      { name: "Takeaway Cups (Large 16oz)", unit: "pcs", guidance: "Count cups" },
      { name: "Cup Lids (Regular)", unit: "pcs", guidance: "Count lids" },
      { name: "Cup Lids (Large)", unit: "pcs", guidance: "Count lids" },
      { name: "Paper Bags", unit: "pcs", guidance: "Count bags" },
      { name: "Takeaway Containers", unit: "pcs", guidance: "Count containers" },
      { name: "Napkins", unit: "pcs", guidance: "Count napkins or packs" },
      { name: "Straws", unit: "pcs", guidance: "Count straws" },
      { name: "Gloves (Disposable)", unit: "pcs", guidance: "Count gloves or boxes (100/box)" },
    ],
  },
  {
    key: "cleaning",
    label: "Cleaning & Hygiene",
    items: [
      { name: "Dish Soap / Detergent", unit: "L", guidance: "Measure in litres" },
      { name: "Surface Sanitiser", unit: "L", guidance: "Measure in litres" },
      { name: "Hand Soap", unit: "L", guidance: "Measure in litres" },
      { name: "Sponges / Scourers", unit: "pcs", guidance: "Count pieces" },
      { name: "Bin Liners", unit: "pcs", guidance: "Count bags or rolls" },
      { name: "Paper Towels", unit: "rolls", guidance: "Count rolls" },
    ],
  },
];

export const STOCK_IN_REASONS = [
  { key: "supplier-delivery", label: "Supplier Delivery" },
  { key: "transfer-in", label: "Transfer from Another Branch" },
  { key: "return", label: "Customer Return" },
  { key: "adjustment", label: "Stock Count Adjustment" },
  { key: "other-in", label: "Other" },
];
export const STOCK_OUT_REASONS = [
  { key: "daily-usage", label: "Daily Usage / Consumption" },
  { key: "waste-spoilage", label: "Waste / Spoilage" },
  { key: "breakage", label: "Breakage / Damage" },
  { key: "transfer-out", label: "Transfer to Another Branch" },
  { key: "theft-loss", label: "Theft / Loss" },
  { key: "adjustment", label: "Stock Count Adjustment" },
  { key: "other-out", label: "Other" },
];

export const STOCK_CATEGORY_KEYS = STOCK_CATEGORIES.map((category) => category.key);

/** Reason keys accepted for each kind of movement. */
export const MOVEMENT_REASONS = Object.freeze({
  "stock-in": STOCK_IN_REASONS.map((reason) => reason.key),
  "stock-out": STOCK_OUT_REASONS.map((reason) => reason.key),
});
