/**
 * Chart of accounts for an Australian cafe: the income and expense categories
 * the ledger accepts, with the guidance text shown beside each field.
 */
export const INCOME_CATEGORIES = [
  {
    key: "sales-revenue",
    label: "Sales Revenue",
    description: "Revenue from direct product sales across all channels",
    subcategories: [
      {
        key: "coffee-hot-drinks",
        label: "Coffee & Hot Drinks",
        placeholder:
          "e.g. $8,500 — total espresso, latte, cappuccino, tea, hot chocolate sales for the period",
      },
      {
        key: "food-meals",
        label: "Food & Meals",
        placeholder: "e.g. $4,200 — sandwiches, toasties, cakes, pastries, breakfast/lunch items",
      },
      {
        key: "cold-drinks-smoothies",
        label: "Cold Drinks & Smoothies",
        placeholder: "e.g. $1,800 — iced coffee, juices, smoothies, frappes, bottled drinks",
      },
      {
        key: "merchandise",
        label: "Merchandise",
        placeholder: "e.g. $350 — branded cups, retail coffee beans, keep cups, gift items",
      },
      {
        key: "other-sales",
        label: "Other Sales",
        placeholder: "e.g. $200 — any other product sales not covered above",
      },
    ],
  },
  {
    key: "delivery-platform",
    label: "Delivery & Platform Revenue",
    description: "Income received from third-party delivery platforms and your own delivery",
    subcategories: [
      {
        key: "uber-eats",
        label: "UberEats",
        placeholder: "e.g. $2,100 — net revenue received from UberEats after their commission",
      },
      {
        key: "doordash",
        label: "DoorDash",
        placeholder: "e.g. $1,400 — net revenue received from DoorDash orders",
      },
      { key: "menulog", label: "Menulog", placeholder: "e.g. $600 — net revenue from Menulog orders" },
      {
        key: "own-delivery",
        label: "Own Delivery",
        placeholder: "e.g. $800 — revenue from your own delivery service (phone/website orders)",
      },
    ],
  },
  {
    key: "catering",
    label: "Catering Income",
    description: "Revenue from corporate catering, events, and bulk orders",
    subcategories: [
      {
        key: "corporate-catering",
        label: "Corporate Catering",
        placeholder: "e.g. $3,000 — office meetings, corporate events, regular workplace orders",
      },
      {
        key: "event-catering",
        label: "Event Catering",
        placeholder: "e.g. $1,500 — weddings, parties, community events",
      },
      {
        key: "bulk-orders",
        label: "Bulk Orders",
        placeholder: "e.g. $700 — large quantity orders for organisations",
      },
    ],
  },
  {
    key: "gift-cards-vouchers",
    label: "Gift Cards & Vouchers",
    description: "Income from gift card sales and voucher purchases",
    subcategories: [
      {
        key: "gift-cards",
        label: "Gift Card Sales",
        placeholder: "e.g. $450 — physical and digital gift card purchases by customers",
      },
      {
        key: "vouchers",
        label: "Voucher Sales",
        placeholder: "e.g. $200 — promotional vouchers, experience vouchers",
      },
    ],
  },
  {
    key: "loyalty-program",
    label: "Loyalty Program Revenue",
    description: "Additional revenue attributed to loyalty/rewards programs",
    subcategories: [
      {
        key: "loyalty-revenue",
        label: "Loyalty Program Revenue",
        placeholder: "e.g. $300 — extra revenue driven by loyalty card or app program",
      },
    ],
  },
  {
    key: "other-income",
    label: "Other Income",
    description: "Any other business income not covered by the categories above",
    subcategories: [
      {
        key: "interest-income",
        label: "Interest Income",
        placeholder: "e.g. $50 — interest earned on business savings or term deposits",
      },
      {
        key: "rent-sublease",
        label: "Rent / Sublease Income",
        placeholder: "e.g. $500 — income from subletting part of your premises",
      },
      {
        key: "government-grants",
        label: "Government Grants & Subsidies",
        placeholder: "e.g. $1,000 — ATO cashflow boost, state grants, apprenticeship subsidies",
      },
      {
        key: "insurance-payouts",
        label: "Insurance Payouts",
        placeholder: "e.g. $2,000 — claims paid out by your insurer",
      },
      {
        key: "asset-sales",
        label: "Asset Sales",
        placeholder: "e.g. $800 — sale of old equipment, furniture, or vehicle",
      },
      {
        key: "miscellaneous",
        label: "Miscellaneous Income",
        placeholder: "e.g. $150 — any other income (vending machines, ATM commissions, etc.)",
      },
    ],
  },
];

export const EXPENSE_CATEGORIES = [
  {
    key: "labour-costs",
    label: "Labour Costs",
    description: "All staff-related costs — typically 30–35% of revenue for Australian cafes",
    subcategories: [
      {
        key: "wages-ordinary",
        label: "Wages (Ordinary Hours)",
        placeholder: "e.g. $12,500 — total regular-hours pay for all staff before tax",
      },
      {
        key: "penalty-rates",
        label: "Penalty Rates",
        placeholder: "e.g. $3,200 — weekend, public holiday, and evening loading under Fair Work",
      },
      {
        key: "casual-loading",
        label: "Casual Loading (25%)",
        placeholder: "e.g. $1,800 — the 25% casual loading paid on top of base rates",
      },
      {
        key: "overtime",
        label: "Overtime",
        placeholder: "e.g. $600 — overtime hours paid at 1.5× or 2× rates",
      },
      {
        key: "superannuation",
        label: "Superannuation (12%)",
        placeholder: "e.g. $2,100 — mandatory super guarantee contributions (12% of ordinary time earnings)",
      },
      {
        key: "workcover",
        label: "WorkCover / Workers' Comp",
        placeholder: "e.g. $350 — state-based workers' compensation insurance premium",
      },
      {
        key: "payroll-tax",
        label: "Payroll Tax",
        placeholder: "e.g. $0 — only applies if total AU wages exceed state threshold (VIC: $900K+)",
      },
      {
        key: "leave-provisions",
        label: "Leave Provisions",
        placeholder: "e.g. $800 — accrued annual leave, personal/sick leave, long service leave costs",
      },
      {
        key: "staff-training",
        label: "Staff Training & Certifications",
        placeholder: "e.g. $250 — barista training, food safety cert, RSA, first aid courses",
      },
      {
        key: "uniforms-ppe",
        label: "Uniforms / PPE",
        placeholder: "e.g. $180 — staff shirts, aprons, non-slip shoes, gloves",
      },
      {
        key: "recruitment",
        label: "Recruitment Costs",
        placeholder: "e.g. $300 — job ads on Seek/Indeed, recruitment agency fees",
      },
    ],
  },
  {
    key: "cogs",
    label: "Cost of Goods Sold (COGS)",
    description: "Direct costs of products you sell — typically 25–35% of revenue",
    subcategories: [
      {
        key: "coffee-beans-tea",
        label: "Coffee Beans & Tea",
        placeholder: "e.g. $2,800 — wholesale coffee beans, tea leaves, chai mix",
      },
      {
        key: "milk-dairy",
        label: "Milk & Dairy Alternatives",
        placeholder: "e.g. $1,200 — full cream, skim, oat, soy, almond, coconut milk",
      },
      {
        key: "food-ingredients",
        label: "Food Ingredients & Raw Materials",
        placeholder: "e.g. $3,500 — bread, butter, cheese, meats, vegetables, sauces, baking supplies",
      },
      {
        key: "beverages-bottled",
        label: "Beverages (Bottled/Canned)",
        placeholder: "e.g. $600 — soft drinks, juices, kombucha, water bottles",
      },
      {
        key: "wastage-spoilage",
        label: "Wastage / Spoilage",
        placeholder: "e.g. $400 — food thrown out due to expiry, over-production, or damage",
      },
      {
        key: "stocktake-variance",
        label: "Stocktake Variance",
        placeholder: "e.g. $150 — difference between expected and actual stock levels",
      },
    ],
  },
  {
    key: "packaging-consumables",
    label: "Packaging & Consumables",
    description: "Single-use items and supplies consumed during daily operations",
    subcategories: [
      {
        key: "takeaway-cups",
        label: "Takeaway Cups, Lids & Straws",
        placeholder: "e.g. $450 — paper/plastic cups, lids, straws, stirrers",
      },
      {
        key: "food-containers",
        label: "Food Containers & Bags",
        placeholder: "e.g. $300 — takeaway containers, paper bags, cling wrap, foil",
      },
      {
        key: "napkins-cutlery",
        label: "Napkins, Cutlery & Serviettes",
        placeholder: "e.g. $120 — disposable napkins, wooden/plastic cutlery",
      },
      {
        key: "cleaning-supplies",
        label: "Cleaning Supplies",
        placeholder: "e.g. $200 — dishwashing liquid, sanitiser, cloths, sponges, bin liners",
      },
    ],
  },
  {
    key: "rent-occupancy",
    label: "Rent & Occupancy",
    description: "Premises costs — aim for 10–15% of revenue",
    subcategories: [
      {
        key: "rent-lease",
        label: "Lease / Rent Payments",
        placeholder: "e.g. $4,500 — monthly commercial lease payment for your premises",
      },
      {
        key: "outgoings",
        label: "Outgoings (Council Rates, Strata)",
        placeholder: "e.g. $600 — council rates, strata/body corporate fees, land tax passed through",
      },
      {
        key: "fitout-depreciation",
        label: "Fit-out / Leasehold Improvements",
        placeholder: "e.g. $350 — depreciation of shop fit-out, counters, seating, signage",
      },
      {
        key: "security-deposit",
        label: "Security Deposit / Bond",
        placeholder: "e.g. $0 — typically a one-off; enter if paid this period",
      },
    ],
  },
  {
    key: "utilities",
    label: "Utilities",
    description: "Essential services for running your premises",
    subcategories: [
      {
        key: "electricity",
        label: "Electricity",
        placeholder: "e.g. $800 — espresso machines, fridges, lights, AC are big power users",
      },
      { key: "gas", label: "Gas", placeholder: "e.g. $250 — kitchen cooking, water heating" },
      {
        key: "water",
        label: "Water & Sewerage",
        placeholder: "e.g. $180 — water usage and sewerage charges",
      },
      {
        key: "internet-phone",
        label: "Internet & Phone / NBN",
        placeholder: "e.g. $120 — business internet (NBN), landline, mobile plans",
      },
    ],
  },
  {
    key: "equipment-maintenance",
    label: "Equipment & Maintenance",
    description: "Purchase, lease, and servicing of business equipment",
    subcategories: [
      {
        key: "coffee-machine",
        label: "Coffee Machine (Lease/Purchase/Service)",
        placeholder: "e.g. $500 — monthly lease or service/repair costs for espresso machine",
      },
      {
        key: "grinder",
        label: "Grinder Maintenance & Burrs",
        placeholder: "e.g. $150 — grinder servicing, burr replacements",
      },
      {
        key: "refrigeration",
        label: "Refrigeration & Freezer",
        placeholder: "e.g. $200 — fridge/freezer repairs, gas top-ups, new units",
      },
      {
        key: "dishwasher",
        label: "Dishwasher",
        placeholder: "e.g. $100 — commercial dishwasher lease, repairs, chemicals",
      },
      {
        key: "kitchen-equipment",
        label: "Kitchen Equipment",
        placeholder: "e.g. $300 — oven, toaster, blender, sandwich press repairs or purchase",
      },
      {
        key: "pos-hardware",
        label: "POS Hardware",
        placeholder: "e.g. $80 — terminals, receipt printers, cash drawer, card readers",
      },
      {
        key: "general-repairs",
        label: "General Repairs & Maintenance",
        placeholder: "e.g. $250 — plumbing, electrical, painting, fixture repairs",
      },
    ],
  },
  {
    key: "insurance",
    label: "Insurance",
    description: "Business insurance premiums — essential for risk management",
    subcategories: [
      {
        key: "public-liability",
        label: "Public Liability",
        placeholder: "e.g. $150/mo — covers injury to customers or damage to third-party property",
      },
      {
        key: "product-liability",
        label: "Product Liability",
        placeholder: "e.g. $80/mo — covers claims from food/drink products causing harm",
      },
      {
        key: "business-interruption",
        label: "Business Interruption",
        placeholder: "e.g. $100/mo — covers lost income during forced closure (fire, flood, etc.)",
      },
      {
        key: "contents-equipment",
        label: "Contents / Equipment Insurance",
        placeholder: "e.g. $120/mo — covers theft, damage, or breakdown of equipment & contents",
      },
      {
        key: "workers-comp-insurance",
        label: "Workers' Compensation Insurance",
        placeholder: "e.g. $200/mo — mandatory cover for workplace injuries (may overlap with WorkCover)",
      },
      {
        key: "cyber-insurance",
        label: "Cyber Insurance",
        placeholder: "e.g. $50/mo — covers data breaches, cyber attacks, POS system hacks",
      },
      {
        key: "management-liability",
        label: "Management Liability",
        placeholder: "e.g. $60/mo — covers directors/owners against management-related claims",
      },
      {
        key: "glass-insurance",
        label: "Glass Insurance",
        placeholder: "e.g. $30/mo — covers shopfront glass, display cases, windows",
      },
    ],
  },
  {
    key: "licensing-registration",
    label: "Licensing & Registration",
    description: "Australian business licences, permits, and registrations",
    subcategories: [
      {
        key: "food-registration",
        label: "Food Business Registration (Council)",
        placeholder: "e.g. $500/yr — annual registration with your local council to operate a food business",
      },
      {
        key: "liquor-license",
        label: "Liquor License",
        placeholder: "e.g. $300/yr — if you serve alcohol (beer, wine, cocktails)",
      },
      {
        key: "music-license",
        label: "Music License (APRA AMCOS / OneMusic)",
        placeholder: "e.g. $400/yr — required if you play music in-store (radio, Spotify, playlists)",
      },
      {
        key: "outdoor-dining",
        label: "Outdoor Dining / Footpath Permit",
        placeholder: "e.g. $250/yr — council permit for tables/chairs on the footpath",
      },
      {
        key: "signage-permit",
        label: "Signage Permit",
        placeholder: "e.g. $150 — council approval for A-frames, awning signs, shopfront signs",
      },
      {
        key: "business-name",
        label: "Business Name Registration (ASIC)",
        placeholder: "e.g. $39/yr — ASIC annual renewal for your registered business name",
      },
      {
        key: "food-safety-cert",
        label: "Food Safety Supervisor Certificate",
        placeholder: "e.g. $150 — mandatory certificate (one per premises), renewal every 5 years",
      },
      {
        key: "health-permits",
        label: "Health & Safety Permits",
        placeholder: "e.g. $200 — any additional permits required by your state/council",
      },
    ],
  },
  {
    key: "compliance-regulatory",
    label: "Compliance & Regulatory",
    description: "Costs to meet Australian food safety, health, and environmental regulations",
    subcategories: [
      {
        key: "health-inspections",
        label: "Health Inspection Fees",
        placeholder: "e.g. $0 — most council inspections are included in registration, but some charge extra",
      },
      {
        key: "fire-safety",
        label: "Fire Safety Compliance",
        placeholder:
          "e.g. $300/yr — fire extinguisher servicing, exit signs, fire blanket, annual inspection",
      },
      {
        key: "pest-control",
        label: "Pest Control (Scheduled)",
        placeholder: "e.g. $150/quarter — mandatory regular pest treatment for food businesses",
      },
      {
        key: "grease-trap",
        label: "Grease Trap Servicing",
        placeholder: "e.g. $200/quarter — required cleaning and disposal of grease trap waste",
      },
      {
        key: "waste-management",
        label: "Waste Management & Bin Hire",
        placeholder: "e.g. $250/mo — commercial waste collection, recycling, organics bins",
      },
      {
        key: "environmental-fees",
        label: "Environmental Health Fees",
        placeholder: "e.g. $100 — state/council environmental compliance costs",
      },
      {
        key: "accessibility",
        label: "Accessibility Compliance",
        placeholder: "e.g. $0 — costs for disability access upgrades if required",
      },
    ],
  },
  {
    key: "marketing-advertising",
    label: "Marketing & Advertising",
    description: "All promotional spend to attract and retain customers",
    subcategories: [
      {
        key: "social-media-ads",
        label: "Social Media Ads (Meta, Google, TikTok)",
        placeholder: "e.g. $500/mo — paid Facebook, Instagram, Google Ads, TikTok campaigns",
      },
      {
        key: "local-marketing",
        label: "Local Marketing & Sponsorships",
        placeholder: "e.g. $200/mo — flyers, local newspaper, community event sponsorships",
      },
      {
        key: "website-hosting",
        label: "Website / Domain / Hosting",
        placeholder: "e.g. $30/mo — domain registration, web hosting, website builder subscription",
      },
      {
        key: "photography-content",
        label: "Photography / Content Creation",
        placeholder: "e.g. $300 — professional food photography, social media content creation",
      },
      {
        key: "platform-commissions",
        label: "Platform Commissions (UberEats etc.)",
        placeholder: "e.g. $900/mo — the ~30% commission charged by delivery platforms on orders",
      },
      {
        key: "email-marketing",
        label: "Email Marketing Tools",
        placeholder: "e.g. $30/mo — Mailchimp, Campaign Monitor, or similar email platform costs",
      },
      {
        key: "loyalty-program-costs",
        label: "Loyalty Program Costs",
        placeholder: "e.g. $50/mo — loyalty card printing, app subscription, reward redemptions",
      },
    ],
  },
  {
    key: "professional-services",
    label: "Professional Services",
    description: "External professional advice and support",
    subcategories: [
      {
        key: "accountant",
        label: "Accountant / Bookkeeper",
        placeholder: "e.g. $400/mo — BAS lodgement, tax returns, financial advice, monthly bookkeeping",
      },
      {
        key: "legal-fees",
        label: "Legal Fees",
        placeholder: "e.g. $500 — lease review, employment contracts, dispute resolution",
      },
      {
        key: "consulting",
        label: "Business Consulting",
        placeholder: "e.g. $200 — menu consulting, business strategy, operational improvement",
      },
      {
        key: "hr-advisory",
        label: "HR Advisory",
        placeholder: "e.g. $150 — Fair Work compliance advice, employment contract templates",
      },
    ],
  },
  {
    key: "technology-software",
    label: "Technology & Software",
    description: "Digital tools and platforms for running your business",
    subcategories: [
      {
        key: "pos-software",
        label: "POS Software Subscription",
        placeholder: "e.g. $80/mo — Square, Lightspeed, Kounta, or similar POS system",
      },
      {
        key: "accounting-software",
        label: "Accounting Software",
        placeholder: "e.g. $60/mo — Xero, MYOB, or QuickBooks subscription",
      },
      {
        key: "rostering-software",
        label: "Rostering Software",
        placeholder: "e.g. $40/mo — Deputy, Tanda, or similar staff scheduling tool",
      },
      {
        key: "online-ordering",
        label: "Online Ordering Platform",
        placeholder: "e.g. $50/mo — own online ordering website or app subscription",
      },
      {
        key: "merchant-fees",
        label: "Card Processing / Merchant Fees",
        placeholder: "e.g. $350/mo — EFTPOS terminal fees, card processing (typically 1.5–2% of card sales)",
      },
      {
        key: "website-maintenance",
        label: "Website Maintenance",
        placeholder: "e.g. $50/mo — updates, security, plugins, developer time",
      },
    ],
  },
  {
    key: "banking-finance",
    label: "Banking & Finance",
    description: "Bank fees, loan repayments, and financial charges",
    subcategories: [
      {
        key: "bank-fees",
        label: "Bank Account Fees",
        placeholder: "e.g. $30/mo — monthly business account fees, transaction charges",
      },
      {
        key: "loan-repayments",
        label: "Loan Repayments & Interest",
        placeholder: "e.g. $1,200/mo — business loan principal + interest repayments",
      },
      {
        key: "credit-card-fees",
        label: "Credit Card Surcharges",
        placeholder: "e.g. $80/mo — surcharges on business credit card transactions",
      },
      {
        key: "equipment-finance",
        label: "Asset / Equipment Finance",
        placeholder: "e.g. $400/mo — chattel mortgage or hire purchase repayments on equipment",
      },
    ],
  },
  {
    key: "cleaning-hygiene",
    label: "Cleaning & Hygiene",
    description: "Professional cleaning and hygiene services",
    subcategories: [
      {
        key: "commercial-cleaning",
        label: "Commercial Cleaning Service",
        placeholder: "e.g. $300/mo — professional deep cleaning of premises",
      },
      {
        key: "pest-control-service",
        label: "Pest Control Service",
        placeholder: "e.g. $150/quarter — scheduled pest inspections and treatments",
      },
      {
        key: "waste-removal",
        label: "Waste Removal & Recycling",
        placeholder: "e.g. $200/mo — commercial waste collection beyond council service",
      },
      {
        key: "grease-trap-service",
        label: "Grease Trap Servicing",
        placeholder: "e.g. $200/quarter — pump-out and cleaning of kitchen grease traps",
      },
    ],
  },
  {
    key: "depreciation",
    label: "Depreciation & Amortisation",
    description: "Non-cash expense for wear and tear on business assets (tax deductible)",
    subcategories: [
      {
        key: "equipment-depreciation",
        label: "Equipment Depreciation",
        placeholder: "e.g. $300/mo — annual depreciation of coffee machine, fridges, ovens spread monthly",
      },
      {
        key: "fitout-depreciation",
        label: "Fit-out / Leasehold Improvements",
        placeholder: "e.g. $200/mo — depreciation of shop fit-out over the lease term",
      },
      {
        key: "vehicle-depreciation",
        label: "Vehicle Depreciation",
        placeholder: "e.g. $150/mo — if you own a delivery vehicle or business car",
      },
      {
        key: "instant-asset-writeoff",
        label: "Instant Asset Write-off",
        placeholder: "e.g. $5,000 — eligible assets under the ATO instant asset write-off threshold",
      },
    ],
  },
  {
    key: "vehicle-delivery",
    label: "Vehicle & Delivery",
    description: "Costs for business vehicles used for deliveries or operations",
    subcategories: [
      {
        key: "fuel",
        label: "Fuel",
        placeholder: "e.g. $300/mo — petrol/diesel for delivery vehicle or business car",
      },
      {
        key: "vehicle-rego",
        label: "Registration & CTP",
        placeholder: "e.g. $80/mo — annual rego and compulsory third party insurance, spread monthly",
      },
      {
        key: "vehicle-insurance",
        label: "Vehicle Insurance",
        placeholder: "e.g. $100/mo — comprehensive or third-party vehicle insurance",
      },
      {
        key: "vehicle-maintenance",
        label: "Vehicle Maintenance",
        placeholder: "e.g. $80/mo — servicing, tyres, repairs, roadside assist",
      },
      {
        key: "tolls",
        label: "Tolls",
        placeholder: "e.g. $50/mo — CityLink, EastLink, or other toll road charges",
      },
    ],
  },
  {
    key: "emergency-contingency",
    label: "Emergency & Contingency",
    description: "Unexpected costs and emergency expenses — set aside 2–5% of revenue",
    subcategories: [
      {
        key: "emergency-repairs",
        label: "Emergency Repairs",
        placeholder: "e.g. $800 — burst pipe, broken espresso machine, electrical fault",
      },
      {
        key: "unexpected-costs",
        label: "Unexpected Costs",
        placeholder: "e.g. $300 — unforeseen expenses not covered by other categories",
      },
      {
        key: "natural-disaster",
        label: "Natural Disaster / Recovery",
        placeholder: "e.g. $0 — flood, storm damage, bushfire cleanup costs",
      },
      {
        key: "theft-loss",
        label: "Theft / Loss",
        placeholder: "e.g. $150 — cash register shortages, stolen equipment, break-in damage",
      },
    ],
  },
  {
    key: "supply-chain",
    label: "Supply Chain & Logistics",
    description: "Costs for getting goods delivered to your premises",
    subcategories: [
      {
        key: "delivery-charges",
        label: "Supplier Delivery Charges",
        placeholder: "e.g. $200/mo — delivery fees charged by food and beverage suppliers",
      },
      {
        key: "freight-shipping",
        label: "Freight / Shipping",
        placeholder: "e.g. $100/mo — shipping costs for specialty items, online orders",
      },
      {
        key: "storage",
        label: "Storage / Cold Storage Rental",
        placeholder: "e.g. $150/mo — off-site storage or cool room rental for overflow stock",
      },
    ],
  },
];

function index(categories) {
  const pairs = new Set();
  for (const category of categories) {
    for (const subcategory of category.subcategories) pairs.add(`${category.key}/${subcategory.key}`);
  }
  return pairs;
}

const INCOME_PAIRS = index(INCOME_CATEGORIES);
const EXPENSE_PAIRS = index(EXPENSE_CATEGORIES);

/** Is this category/subcategory pair part of the chart of accounts? */
export function isValidCategory(type, category, subcategory) {
  const pairs = type === "income" ? INCOME_PAIRS : EXPENSE_PAIRS;
  return pairs.has(`${category}/${subcategory}`);
}

/** Display label for a category or `category/subcategory` pair. */
export function categoryLabel(type, category, subcategory) {
  const found = (type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).find(
    (entry) => entry.key === category,
  );
  if (!found) return subcategory ?? category;
  if (!subcategory) return found.label;
  return found.subcategories.find((entry) => entry.key === subcategory)?.label ?? subcategory;
}
