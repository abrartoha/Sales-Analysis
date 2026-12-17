/**
 * Static content for the demonstration dataset: a three-branch Melbourne cafe
 * group, its menu, team, suppliers and stockroom.
 *
 * Everything here is fictional. Email addresses use the reserved example.com
 * domain and phone numbers come from the ranges ACMA sets aside for fiction,
 * so nothing the app sends from demo data can reach a real person.
 */

/** Trading hours covered by the sales model (hour of day, local time). */
export const TRADING_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];

/**
 * Share of a day's orders falling in each trading hour, by the kind of
 * neighbourhood a branch serves. Values are relative; they are normalised
 * when used.
 */
export const HOUR_PROFILES = {
  // Office workers: a sharp 8 am peak, a lunch bump, quiet weekends.
  office: {
    weekday: [5, 12, 17, 12.5, 8.5, 7.5, 11.5, 10, 6.5, 5.5, 4],
    weekend: [0, 5, 10, 14, 16, 15, 14, 11, 8, 5, 2],
  },
  // Brunch destination: slow starts, long late mornings, big weekends.
  brunch: {
    weekday: [2.5, 8, 12.5, 13, 11.5, 10.5, 13, 11.5, 8, 6, 3.5],
    weekend: [0, 3.5, 8.5, 13.5, 16.5, 15.5, 14, 11.5, 8.5, 6, 2.5],
  },
  // Shopping strip: steadier through the day.
  village: {
    weekday: [4, 10.5, 14.5, 12.5, 10, 9, 12, 10.5, 7.5, 6, 3.5],
    weekend: [0, 5, 10, 14, 15.5, 14.5, 13.5, 11, 8.5, 6, 2],
  },
};

/**
 * `dailyOrders` is indexed by day of week (0 = Sunday) and describes a normal
 * week at the reference date; growth, season, weather and holidays are applied
 * on top by the sales model.
 */
export const BRANCHES = [
  {
    code: "CBD",
    orderPrefix: "CBD",
    name: "InsightBrew CBD",
    address: "245 Flinders Lane",
    suburb: "Melbourne",
    postcode: "3000",
    phone: "(03) 7010 2451",
    openedOn: "2021-03-15",
    seats: 38,
    profile: "office",
    dailyOrders: [95, 300, 318, 328, 334, 345, 135],
    annualGrowth: 0.05,
    publicHolidayFactor: 0.35,
    channelMix: { "in-store": 30, takeaway: 54, online: 6, "uber-eats": 5.5, doordash: 3, menulog: 1.5 },
    productBias: { "Long Black": 1.35, Espresso: 1.4, "Batch Brew": 1.4, "Ham & Cheese Toastie": 1.3 },
    foodFactor: 0.9,
    memberShare: 0.42,
    rent: 7400,
  },
  {
    code: "Fitzroy",
    orderPrefix: "FTZ",
    name: "InsightBrew Fitzroy",
    address: "112 Brunswick Street",
    suburb: "Fitzroy",
    postcode: "3065",
    phone: "(03) 7010 1124",
    openedOn: "2022-08-01",
    seats: 46,
    profile: "brunch",
    dailyOrders: [322, 170, 176, 184, 198, 226, 344],
    annualGrowth: 0.1,
    publicHolidayFactor: 1.05,
    channelMix: { "in-store": 48, takeaway: 33, online: 4, "uber-eats": 8.5, doordash: 4.5, menulog: 2 },
    productBias: {
      Magic: 1.4,
      "Matcha Latte": 1.4,
      "Iced Matcha": 1.4,
      "Smashed Avo on Sourdough": 1.5,
      "Granola Bowl": 1.3,
      "Single Origin Pour Over": 1.5,
    },
    foodFactor: 1.3,
    memberShare: 0.33,
    rent: 5300,
  },
  {
    code: "South Yarra",
    orderPrefix: "SYA",
    name: "InsightBrew South Yarra",
    address: "18 Toorak Road",
    suburb: "South Yarra",
    postcode: "3141",
    phone: "(03) 7010 0183",
    openedOn: "2024-02-12",
    seats: 30,
    profile: "village",
    dailyOrders: [242, 152, 158, 162, 172, 194, 262],
    annualGrowth: 0.17,
    publicHolidayFactor: 0.95,
    channelMix: { "in-store": 38, takeaway: 42, online: 5, "uber-eats": 8, doordash: 5, menulog: 2 },
    productBias: {
      "Berry Smoothie": 1.5,
      "Fresh Orange Juice": 1.4,
      "Almond Croissant": 1.25,
      "Halloumi Salad Bowl": 1.3,
      "Iced Latte": 1.2,
    },
    foodFactor: 1.05,
    memberShare: 0.25,
    rent: 6100,
  },
];

/**
 * The menu. `weight` is popularity within the product's group; `dayparts`
 * scales it across [early 6–8, mid-morning 9–10, lunch 11–13, afternoon 14–16];
 * `season` marks drinks that follow the weather.
 */
const product = (name, category, price, cost, weight, options = {}) => ({
  name,
  category,
  price,
  cost,
  weight,
  dayparts: options.dayparts ?? [1, 1, 1, 1],
  season: options.season ?? null,
  gstFree: options.gstFree ?? false,
  description: options.description ?? null,
});

export const MENU = [
  // Coffee
  product("Flat White", "Coffee", 5.5, 1.35, 20, { description: "Double ristretto, silky steamed milk." }),
  product("Latte", "Coffee", 5.5, 1.4, 19, {
    description: "Espresso with steamed milk and a thin layer of foam.",
  }),
  product("Cappuccino", "Coffee", 5.5, 1.4, 12, {
    description: "Espresso, steamed milk, chocolate dusting.",
  }),
  product("Long Black", "Coffee", 5.0, 0.9, 8, { description: "Double espresso over hot water." }),
  product("Espresso", "Coffee", 4.2, 0.75, 2.5, { dayparts: [1.2, 1, 1.1, 0.8] }),
  product("Piccolo", "Coffee", 4.8, 1.0, 3),
  product("Magic", "Coffee", 5.3, 1.2, 4.5, {
    description: "A Melbourne original: double ristretto, three-quarter flat white.",
  }),
  product("Mocha", "Coffee", 6.2, 1.7, 4, { season: "hot" }),
  product("Batch Brew", "Coffee", 4.8, 0.7, 3.5, {
    dayparts: [1.5, 1, 0.7, 0.6],
    description: "Filter coffee, rotating single origin.",
  }),

  // Specialty
  product("Chai Latte", "Specialty", 6.0, 1.5, 5, { season: "hot", dayparts: [0.8, 1, 1, 1.3] }),
  product("Matcha Latte", "Specialty", 6.5, 1.9, 3.5, { dayparts: [0.7, 1, 1.1, 1.4] }),
  product("Hot Chocolate", "Specialty", 5.8, 1.5, 3.5, { season: "hot", dayparts: [0.7, 1, 0.9, 1.5] }),
  product("Turmeric Latte", "Specialty", 6.2, 1.6, 1.2, { season: "hot" }),
  product("Single Origin Pour Over", "Specialty", 7.5, 2.1, 1.5, { dayparts: [0.6, 1.3, 1, 1] }),

  // Cold drinks
  product("Iced Latte", "Cold Drinks", 6.5, 1.6, 5, { season: "cold", dayparts: [0.6, 0.9, 1.2, 1.5] }),
  product("Iced Long Black", "Cold Drinks", 6.0, 1.0, 2.5, {
    season: "cold",
    dayparts: [0.7, 0.9, 1.2, 1.4],
  }),
  product("Cold Brew", "Cold Drinks", 6.5, 1.2, 3, { season: "cold", dayparts: [0.7, 1, 1.2, 1.4] }),
  product("Iced Matcha", "Cold Drinks", 7.0, 2.0, 2, { season: "cold", dayparts: [0.4, 0.9, 1.2, 1.6] }),
  product("Fresh Orange Juice", "Cold Drinks", 8.0, 2.9, 2.5, { dayparts: [1.1, 1.3, 1, 0.7] }),
  product("Berry Smoothie", "Cold Drinks", 9.5, 3.2, 2, { season: "cold", dayparts: [0.8, 1.2, 1.1, 1] }),
  product("Sparkling Water", "Cold Drinks", 4.5, 1.4, 1.2, { dayparts: [0.3, 0.6, 1.6, 1.2] }),

  // Pastry
  product("Butter Croissant", "Pastry", 5.8, 1.9, 10, { dayparts: [1.5, 1.2, 0.5, 0.5] }),
  product("Almond Croissant", "Pastry", 7.2, 2.5, 9, { dayparts: [1.3, 1.3, 0.6, 0.7] }),
  product("Pain au Chocolat", "Pastry", 6.5, 2.2, 6, { dayparts: [1.3, 1.2, 0.6, 0.8] }),
  product("Blueberry Muffin", "Pastry", 5.9, 1.8, 7, { dayparts: [1.2, 1.1, 0.8, 1] }),
  product("Banana Bread", "Pastry", 6.2, 1.6, 8, {
    dayparts: [1.1, 1.1, 0.8, 1.2],
    description: "Toasted, with whipped butter.",
  }),
  product("Cinnamon Scroll", "Pastry", 6.8, 2.1, 5, { dayparts: [1, 1.2, 0.8, 1.2] }),
  product("Choc Chip Cookie", "Pastry", 4.5, 1.2, 6, { dayparts: [0.4, 0.8, 1.2, 1.9] }),

  // Food
  product("Bacon & Egg Roll", "Food", 13.5, 4.3, 12, { dayparts: [2.2, 1.3, 0.4, 0.2] }),
  product("Smashed Avo on Sourdough", "Food", 19.5, 6.2, 10, {
    dayparts: [0.9, 1.7, 1, 0.4],
    description: "Feta, cherry tomato, dukkah, poached egg.",
  }),
  product("Granola Bowl", "Food", 14.5, 4.6, 5, { dayparts: [1.4, 1.5, 0.5, 0.3] }),
  product("Ham & Cheese Toastie", "Food", 12.0, 3.9, 10, { dayparts: [0.6, 0.8, 1.6, 1] }),
  product("Chicken Pesto Focaccia", "Food", 15.5, 5.4, 8, { dayparts: [0.1, 0.5, 1.9, 0.8] }),
  product("Halloumi Salad Bowl", "Food", 17.5, 6.1, 5, { dayparts: [0.05, 0.4, 2, 0.7] }),

  // Retail (unflavoured coffee beans are GST-free food)
  product("House Blend Beans 250g", "Retail", 18.0, 9.5, 6, {
    gstFree: true,
    description: "Our everyday espresso blend, roasted weekly.",
  }),
  product("Single Origin Beans 250g", "Retail", 22.0, 12.0, 3, { gstFree: true }),
  product("Reusable Cup", "Retail", 24.0, 11.0, 1.5),
];

/** Rostered shift shapes: [start, end, unpaid break minutes]. */
export const SHIFT_TYPES = {
  A: ["06:00", "14:00", 30],
  B: ["07:00", "15:00", 30],
  C: ["08:30", "16:30", 30],
  P: ["07:00", "12:00", 0],
  L: ["10:30", "15:00", 0],
  W: ["08:00", "14:00", 30],
};

/**
 * The team. `week` is the usual roster, Monday to Sunday, as shift codes from
 * SHIFT_TYPES ("-" is a day off). Hourly rates sit at or above the Restaurant
 * Industry Award minimums in force from 1 July 2026.
 */
const staff = (name, branch, role, employmentType, rate, week, startDate) => ({
  name,
  branch,
  role,
  employmentType,
  rate,
  week: week.split(""),
  startDate,
});

export const STAFF = [
  staff("Mia Thompson", "CBD", "manager", "full-time", 37.4, "CCCCC--", "2021-03-01"),
  staff("Liam O'Connor", "CBD", "senior-barista", "full-time", 32.6, "AAAAA--", "2021-06-14"),
  staff("Ethan Brown", "CBD", "kitchen", "full-time", 30.2, "BBBBB--", "2022-02-07"),
  staff("Ava Nguyen", "CBD", "barista", "part-time", 28.4, "PPP-P--", "2023-04-17"),
  staff("Isla Patel", "CBD", "cashier", "casual", 27.2, "LLLL---", "2024-09-02"),
  staff("Noah Williams", "CBD", "barista", "casual", 27.9, "-----BB", "2025-02-10"),
  staff("Chloe Martin", "CBD", "kitchen", "part-time", 28.4, "----LWW", "2023-11-20"),

  staff("Sophie Tran", "Fitzroy", "manager", "full-time", 36.9, "--CCCBB", "2022-07-18"),
  staff("Jack Murphy", "Fitzroy", "senior-barista", "full-time", 32.1, "AA--AAA", "2022-08-01"),
  staff("Harvey Kelly", "Fitzroy", "kitchen", "full-time", 30.6, "--BBBBB", "2023-01-09"),
  staff("Zoe Papadopoulos", "Fitzroy", "barista", "part-time", 28.1, "--AA---", "2024-03-04"),
  staff("Leo Fernandez", "Fitzroy", "supervisor", "part-time", 31.4, "CC-----", "2023-06-26"),
  staff("Grace Kim", "Fitzroy", "kitchen", "casual", 27.6, "LL---WW", "2024-10-14"),
  staff("Oliver Chen", "Fitzroy", "barista", "casual", 27.9, "----PWW", "2025-05-19"),
  staff("Ruby Singh", "Fitzroy", "cashier", "casual", 27.2, "-----WW", "2025-08-25"),

  staff("Hannah Wright", "South Yarra", "manager", "full-time", 36.2, "CCC--BB", "2024-01-29"),
  staff("Daniel Lee", "South Yarra", "senior-barista", "full-time", 31.9, "AAAAA--", "2024-02-05"),
  staff("Matilda Hughes", "South Yarra", "kitchen", "part-time", 28.6, "--BBBW-", "2024-02-12"),
  staff("Emily Scott", "South Yarra", "barista", "part-time", 28.1, "---CCAA", "2024-07-08"),
  staff("Aiden Costa", "South Yarra", "barista", "casual", 27.6, "PP---WW", "2025-03-17"),
  staff("Sam Ali", "South Yarra", "cashier", "casual", 27.2, "----LWW", "2025-09-08"),
];

/** Suppliers and how the cost of goods sold splits between them. */
// prettier-ignore
export const SUPPLIERS = [
  { name: "Northside Coffee Roasters", prefix: "NCR", category: "cogs", subcategory: "coffee-beans-tea", share: 0.24, gst: false, everyDays: 14, terms: 14, description: "Espresso blend,  single origin and decaf" },
  { name: "Yarra Valley Dairy Co", prefix: "YVD", category: "cogs", subcategory: "milk-dairy", share: 0.2, gst: false, everyDays: 7, terms: 7, description: "Milk,  alternative milks,  butter and cream" },
  { name: "Brunswick Artisan Bakery", prefix: "BAB", category: "cogs", subcategory: "food-ingredients", share: 0.23, gst: true, everyDays: 7, terms: 7, description: "Croissants,  pastries and sourdough" },
  { name: "Queen Vic Produce", prefix: "QVP", category: "cogs", subcategory: "food-ingredients", share: 0.2, gst: false, everyDays: 7, terms: 14, description: "Fruit,  vegetables,  eggs and smallgoods" },
  { name: "Melbourne Beverage Supply", prefix: "MBS", category: "cogs", subcategory: "beverages-bottled", share: 0.05, gst: true, everyDays: 28, terms: 30, description: "Juices,  sparkling water and syrups" },
  { name: "EcoPack Australia", prefix: "ECO", category: "packaging-consumables", subcategory: "takeaway-cups", share: 0.08, gst: true, everyDays: 28, terms: 30, description: "Compostable cups,  lids,  bags and napkins" },
];

/**
 * The stockroom. `weekly` is typical weekly usage in the item's unit; `state`
 * is where the stock level should sit when the dataset is generated, so the
 * inventory page always has something that needs attention.
 */
const stock = (name, category, unit, min, cost, weekly, supplier, state = "ok") => ({
  name,
  category,
  unit,
  min,
  cost,
  weekly,
  supplier,
  state,
});

export const INVENTORY = [
  stock("Coffee Beans (House Blend)", "coffee-tea", "kg", 25, 28.5, 62, "Northside Coffee Roasters"),
  stock("Coffee Beans (Single Origin)", "coffee-tea", "kg", 8, 42.0, 11, "Northside Coffee Roasters", "low"),
  stock("Coffee Beans (Decaf)", "coffee-tea", "kg", 4, 34.0, 5, "Northside Coffee Roasters"),
  stock("Chai Mix / Powder", "coffee-tea", "kg", 3, 24.0, 4, "Melbourne Beverage Supply"),
  stock("Hot Chocolate Powder", "coffee-tea", "kg", 4, 18.5, 5, "Melbourne Beverage Supply"),
  stock("Matcha Powder", "coffee-tea", "g", 500, 0.18, 900, "Melbourne Beverage Supply", "critical"),
  stock("Tea Bags (Black)", "coffee-tea", "pcs", 200, 0.12, 180, "Melbourne Beverage Supply"),
  stock("Loose Leaf Tea", "coffee-tea", "g", 400, 0.09, 350, "Melbourne Beverage Supply"),

  stock("Full Cream Milk", "milk-dairy", "L", 120, 1.65, 520, "Yarra Valley Dairy Co"),
  stock("Skim Milk", "milk-dairy", "L", 30, 1.7, 85, "Yarra Valley Dairy Co"),
  stock("Oat Milk", "milk-dairy", "L", 60, 3.2, 210, "Yarra Valley Dairy Co", "low"),
  stock("Soy Milk", "milk-dairy", "L", 30, 2.6, 70, "Yarra Valley Dairy Co"),
  stock("Almond Milk", "milk-dairy", "L", 30, 3.1, 80, "Yarra Valley Dairy Co"),
  stock("Lactose Free Milk", "milk-dairy", "L", 12, 2.4, 22, "Yarra Valley Dairy Co"),
  stock("Butter", "milk-dairy", "kg", 6, 11.5, 9, "Yarra Valley Dairy Co"),
  stock("Cheese", "milk-dairy", "kg", 8, 16.0, 14, "Yarra Valley Dairy Co"),

  stock("White Sugar", "sweeteners-syrups", "kg", 10, 1.9, 8, "Queen Vic Produce"),
  stock("Raw Sugar", "sweeteners-syrups", "kg", 8, 2.4, 6, "Queen Vic Produce"),
  stock("Honey", "sweeteners-syrups", "kg", 3, 14.0, 2, "Queen Vic Produce"),
  stock("Vanilla Syrup", "sweeteners-syrups", "L", 4, 13.5, 5, "Melbourne Beverage Supply"),
  stock("Caramel Syrup", "sweeteners-syrups", "L", 4, 13.5, 4, "Melbourne Beverage Supply", "out"),

  stock("Bread (Loaves)", "food-ingredients", "pcs", 20, 6.5, 95, "Brunswick Artisan Bakery"),
  stock("Croissants (Frozen)", "food-ingredients", "pcs", 120, 1.45, 780, "Brunswick Artisan Bakery"),
  stock("Eggs", "food-ingredients", "pcs", 180, 0.55, 640, "Queen Vic Produce"),
  stock("Bacon", "food-ingredients", "kg", 8, 19.5, 24, "Queen Vic Produce"),
  stock("Avocados", "food-ingredients", "pcs", 60, 1.8, 260, "Queen Vic Produce", "critical"),
  stock("Tomatoes", "food-ingredients", "kg", 8, 5.5, 18, "Queen Vic Produce"),
  stock("Lettuce / Salad Mix", "food-ingredients", "kg", 6, 12.0, 15, "Queen Vic Produce"),
  stock("Banana", "food-ingredients", "pcs", 60, 0.45, 170, "Queen Vic Produce"),

  stock("Juice (Bottled)", "beverages", "pcs", 48, 2.1, 70, "Melbourne Beverage Supply"),
  stock("Water Bottles", "beverages", "pcs", 48, 0.85, 60, "Melbourne Beverage Supply"),
  stock("Kombucha", "beverages", "pcs", 24, 2.9, 30, "Melbourne Beverage Supply"),

  stock("Takeaway Cups (Regular 12oz)", "packaging", "pcs", 1500, 0.14, 2600, "EcoPack Australia"),
  stock("Takeaway Cups (Large 16oz)", "packaging", "pcs", 600, 0.17, 800, "EcoPack Australia"),
  stock("Cup Lids (Regular)", "packaging", "pcs", 1500, 0.06, 2600, "EcoPack Australia", "low"),
  stock("Cup Lids (Large)", "packaging", "pcs", 600, 0.07, 800, "EcoPack Australia"),
  stock("Paper Bags", "packaging", "pcs", 500, 0.09, 900, "EcoPack Australia"),
  stock("Takeaway Containers", "packaging", "pcs", 300, 0.38, 420, "EcoPack Australia"),
  stock("Napkins", "packaging", "pcs", 2000, 0.02, 4200, "EcoPack Australia"),

  stock("Dish Soap / Detergent", "cleaning", "L", 6, 4.8, 5, "EcoPack Australia"),
  stock("Surface Sanitiser", "cleaning", "L", 6, 6.2, 5, "EcoPack Australia"),
  stock("Paper Towels", "cleaning", "rolls", 24, 1.9, 30, "EcoPack Australia"),
  stock("Bin Liners", "cleaning", "pcs", 100, 0.22, 140, "EcoPack Australia"),
];

/**
 * Recurring overheads that are not supplier invoices or payroll.
 * `every` is "month", "quarter" or "year"; quarterly and annual costs fall in
 * the listed months. Amounts are for the whole group unless `perBranch`.
 */
// prettier-ignore
export const OVERHEADS = [
  { key: "rent", category: "rent-occupancy", subcategory: "rent-lease", label: "Rent", every: "month", day: 1, perBranch: "rent", gst: true },
  { key: "outgoings", category: "rent-occupancy", subcategory: "outgoings", label: "Outgoings and body corporate", every: "quarter", months: [1, 4, 7, 10], day: 5, amount: 2850, gst: true },
  { key: "electricity", category: "utilities", subcategory: "electricity", label: "Electricity", every: "month", day: 14, amount: 2450, vary: 0.14, gst: true },
  { key: "gas", category: "utilities", subcategory: "gas", label: "Gas", every: "quarter", months: [2, 5, 8, 11], day: 18, amount: 1380, vary: 0.2, gst: true },
  { key: "water", category: "utilities", subcategory: "water", label: "Water and trade waste", every: "quarter", months: [3, 6, 9, 12], day: 9, amount: 1120, vary: 0.1, gst: false },
  { key: "internet", category: "utilities", subcategory: "internet-phone", label: "Internet and phones", every: "month", day: 22, amount: 387, gst: true },
  { key: "pos", category: "technology-software", subcategory: "pos-software", label: "POS subscription", every: "month", day: 3, amount: 447, gst: true },
  { key: "accounting-software", category: "technology-software", subcategory: "accounting-software", label: "Accounting software", every: "month", day: 3, amount: 78, gst: true },
  { key: "rostering", category: "technology-software", subcategory: "rostering-software", label: "Rostering software", every: "month", day: 3, amount: 132, gst: true },
  { key: "accountant", category: "professional-services", subcategory: "accountant", label: "Bookkeeping and BAS agent", every: "month", day: 28, amount: 880, gst: true },
  { key: "cleaning", category: "cleaning-hygiene", subcategory: "commercial-cleaning", label: "Commercial cleaning", every: "month", day: 26, amount: 2340, gst: true },
  { key: "waste", category: "cleaning-hygiene", subcategory: "waste-removal", label: "Waste and recycling collection", every: "month", day: 12, amount: 690, gst: true },
  { key: "pest", category: "compliance-regulatory", subcategory: "pest-control", label: "Pest control", every: "quarter", months: [1, 4, 7, 10], day: 16, amount: 495, gst: true },
  { key: "bank", category: "banking-finance", subcategory: "bank-fees", label: "Bank account fees", every: "month", day: 1, amount: 66, gst: false },
  { key: "finance", category: "banking-finance", subcategory: "equipment-finance", label: "Espresso machine finance", every: "month", day: 8, amount: 1240, gst: false },
  { key: "machine-service", category: "equipment-maintenance", subcategory: "coffee-machine", label: "Espresso machine service", every: "quarter", months: [3, 6, 9, 12], day: 2, amount: 1150, vary: 0.25, gst: true },
  { key: "workcover", category: "labour-costs", subcategory: "workcover", label: "WorkCover premium instalment", every: "quarter", months: [2, 5, 8, 11], day: 20, amount: 4150, gst: true },
  { key: "liability", category: "insurance", subcategory: "public-liability", label: "Business insurance pack", every: "year", months: [7], day: 15, amount: 8900, gst: true },
  { key: "food-registration", category: "licensing-registration", subcategory: "food-registration", label: "Council food premises registration", every: "year", months: [1], day: 20, amount: 2130, gst: false },
  { key: "music", category: "licensing-registration", subcategory: "music-license", label: "Background music licence", every: "year", months: [9], day: 6, amount: 960, gst: true },
  { key: "head-office", category: "labour-costs", subcategory: "wages-ordinary", label: "Head office salaries (operations and bookkeeping)", every: "month", day: 15, amount: 14200, gst: false },
  { key: "leave", category: "labour-costs", subcategory: "leave-provisions", label: "Annual and personal leave provision", every: "month", day: 28, amount: 5400, vary: 0.06, gst: false },
  { key: "training", category: "labour-costs", subcategory: "staff-training", label: "Barista training and food safety certificates", every: "quarter", months: [2, 5, 8, 11], day: 11, amount: 1650, vary: 0.2, gst: true },
  { key: "loan", category: "banking-finance", subcategory: "loan-repayments", label: "Business loan repayment", every: "month", day: 10, amount: 4350, gst: false },
  { key: "repairs", category: "equipment-maintenance", subcategory: "general-repairs", label: "Repairs and maintenance", every: "month", day: 19, amount: 980, vary: 0.45, gst: true },
  { key: "fitout", category: "depreciation", subcategory: "fitout-depreciation", label: "Fit-out depreciation", every: "month", day: 28, amount: 3900, gst: false },
  { key: "equipment-depreciation", category: "depreciation", subcategory: "equipment-depreciation", label: "Equipment depreciation", every: "month", day: 28, amount: 1850, gst: false },
];

/** Mobile numbers reserved by ACMA for use in fiction. */
// prettier-ignore
export const FICTIONAL_MOBILES = [
  "0491 570 006", "0491 570 156", "0491 570 157", "0491 570 158", "0491 570 159", "0491 570 110",
  "0491 570 313", "0491 570 737", "0491 571 266", "0491 571 491", "0491 571 804", "0491 572 549",
  "0491 572 665", "0491 572 983", "0491 573 770", "0491 573 087", "0491 574 118", "0491 574 632",
  "0491 575 254", "0491 575 789", "0491 576 398", "0491 576 801", "0491 577 426", "0491 577 644",
  "0491 578 957", "0491 578 148", "0491 578 888", "0491 579 212", "0491 579 760", "0491 579 455",
];

// 64 first names and 61 surnames: the two counts share no factor, so walking
// both lists by index gives 3,904 distinct name pairs before any repeats.
// prettier-ignore
export const FIRST_NAMES = [
  "Olivia", "Jack", "Charlotte", "Oliver", "Amelia", "William", "Isla", "Noah", "Mia", "Thomas", "Ava", "James",
  "Grace", "Lucas", "Chloe", "Henry", "Sophie", "Ethan", "Zoe", "Liam", "Ruby", "Leo", "Emily", "Mason",
  "Matilda", "Hugo", "Harper", "Archie", "Evie", "Max", "Lily", "Oscar", "Aisha", "Arjun", "Mei", "Wei",
  "Priya", "Ravi", "Linh", "Minh", "Sofia", "Marco", "Elena", "Dimitri", "Fatima", "Omar", "Yuki", "Kenji",
  "Ngozi", "Kwame", "Siobhan", "Declan", "Ingrid", "Lars", "Camila", "Mateo", "Hana", "Jun", "Tala", "Koa",
  "Freya", "Finn", "Nadia", "Samir",
];

// prettier-ignore
export const LAST_NAMES = [
  "Smith", "Nguyen", "Williams", "Brown", "Wilson", "Taylor", "Chen", "Anderson", "Singh", "Martin", "Thompson",
  "White", "Lee", "Walker", "Patel", "Kelly", "Wang", "Ryan", "Harris", "Robinson", "Tran", "Clarke",
  "Li", "King", "Wright", "Young", "Scott", "Kaur", "Campbell", "Murphy", "Papadopoulos", "Rossi", "Kim",
  "Zhang", "O'Brien", "Hughes", "Edwards", "Ali", "Pham", "Mitchell", "Bennett", "Costa", "Hassan", "Morris",
  "Sharma", "Fraser", "Petrov", "Yamamoto", "Okafor", "Mensah", "Larsen", "Garcia", "Silva", "Novak", "Ibrahim",
  "Dubois", "Kowalski", "Fernando", "Tanaka", "Reid", "Baker",
];

/** Things a barista might jot on a regular's profile. */
export const CUSTOMER_NOTES = [
  "Oat milk, extra hot.",
  "Brings a reusable cup.",
  "Orders for the office on Fridays, usually six coffees.",
  "Prefers the window table.",
  "Half-strength in the afternoon.",
  "Always asks what the single origin is.",
  "Decaf after midday.",
  "Likes the banana bread toasted twice.",
  "Walks the dog past most mornings.",
  "Three-quarter latte, no sugar.",
];

/** What staff write when they ask for time off. */
export const LEAVE_REQUESTS = [
  { reason: "annual-leave", notes: "Family trip to the Gold Coast.", days: 5 },
  { reason: "personal", notes: "Uni exams this week.", days: 3 },
  { reason: "annual-leave", notes: "Long weekend away.", days: 3 },
  { reason: "personal", notes: "Moving house.", days: 2 },
  { reason: "sick-leave", notes: "Medical appointment.", days: 1 },
  { reason: "other", notes: "Sister's wedding.", days: 2 },
  { reason: "annual-leave", notes: "Visiting family interstate.", days: 7 },
];
