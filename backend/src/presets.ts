/** Starting points offered by the setup wizard. Everything they fill in can be changed afterwards. */

/** Only modules that work today belong here. */
export const MODULES = [
  "discounts", "tax", "customers", "inventory", "purchases", "expenses", "quotes", "shifts",
  "loyalty", "batches", "serials", "prescriptions", "restaurant", "branches",
] as const;

export const PERMISSIONS = [
  "sales.create", "sales.discount", "sales.price", "sales.view_all", "sales.void", "sales.refund",
  "products.manage", "inventory.manage", "purchases.manage", "customers.manage", "expenses.manage",
  "reports.view", "settings.manage", "users.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MANAGER = PERMISSIONS.filter((p) => p !== "settings.manage");

export const DEFAULT_ROLES: { name: string; permissions: Permission[]; isOwner?: boolean }[] = [
  { name: "Owner", permissions: [], isOwner: true },
  { name: "Administrator", permissions: [...PERMISSIONS] },
  { name: "Manager", permissions: [...MANAGER] },
  { name: "Cashier", permissions: ["sales.create", "sales.discount", "customers.manage"] },
  { name: "Inventory Manager", permissions: ["products.manage", "inventory.manage", "purchases.manage"] },
  { name: "Accountant", permissions: ["sales.view_all", "expenses.manage", "reports.view"] },
];

interface Field {
  label: string;
  type: "text" | "number" | "date" | "choice";
  options?: string[];
}
export interface Template {
  id: string;
  name: string;
  categories: string[];
  units: string[];
  fields: Field[];
  modules: (typeof MODULES)[number][];
}

const RETAIL = ["discounts", "customers", "tax", "inventory", "purchases", "expenses", "quotes", "shifts"] as Template["modules"];
const text = (label: string): Field => ({ label, type: "text" });
const date = (label: string): Field => ({ label, type: "date" });
const choice = (label: string, ...options: string[]): Field => ({ label, type: "choice", options });
const t = (id: string, name: string, categories: string[], units: string[], fields: Field[] = [], modules = RETAIL): Template => ({ id, name, categories, units, fields, modules });

export const TEMPLATES: Template[] = [
  t("grocery", "Grocery", ["Rice & grains", "Oil & spices", "Snacks", "Drinks", "Household"], ["piece", "kg", "gram", "liter", "packet", "dozen"], [text("Brand"), date("Expiry date")]),
  t("supermarket", "Supermarket", ["Grocery", "Fresh food", "Drinks", "Personal care", "Household"], ["piece", "kg", "gram", "liter", "box", "carton", "packet"], [text("Brand"), date("Expiry date")]),
  t("restaurant", "Restaurant / Cafe", ["Starters", "Main course", "Drinks", "Desserts"], ["plate", "cup", "piece", "glass"], [choice("Spice level", "Mild", "Medium", "Hot")], ["discounts", "tax", "purchases", "expenses", "quotes", "shifts"]),
  t("bakery", "Food & bakery", ["Cakes", "Drinks", "Snacks", "Meals", "Fruits"], ["piece", "plate", "cup", "kg", "gram", "box"], [], ["discounts", "customers", "inventory", "purchases", "expenses", "quotes", "shifts"]),
  t("clothing", "Clothing & fashion", ["Men", "Women", "Kids", "Accessories"], ["piece", "pair", "set"], [choice("Size", "XS", "S", "M", "L", "XL", "XXL"), text("Color"), text("Brand"), text("Material")]),
  t("electronics", "Electronics & mobile", ["Mobiles", "Computers", "Accessories", "Appliances"], ["piece", "set", "box"], [text("Brand"), text("Model"), text("Warranty")]),
  t("pharmacy", "Pharmacy", ["Tablets", "Syrups", "Injections", "Medical supplies"], ["piece", "strip", "bottle", "box"], [text("Generic name"), text("Manufacturer"), text("Batch number"), date("Expiry date")]),
  t("cosmetics", "Cosmetics & beauty", ["Skin care", "Hair care", "Makeup", "Fragrance"], ["piece", "bottle", "box"], [text("Brand"), date("Expiry date")]),
  t("hardware", "Hardware & construction", ["Tools", "Electrical", "Plumbing", "Paint"], ["piece", "kg", "meter", "liter", "box"], [text("Brand"), text("Size")]),
  t("stationery", "Stationery & books", ["Books", "Stationery", "Office supplies"], ["piece", "packet", "box", "dozen"], [text("Author / Brand")]),
  t("furniture", "Furniture", ["Living room", "Bedroom", "Office"], ["piece", "set"], [text("Material"), text("Dimensions")]),
  t("wholesale", "Wholesale & distribution", ["General"], ["piece", "box", "carton", "dozen", "kg"], [text("Brand")]),
  t("general", "General retail", ["General"], ["piece", "box", "packet"], [text("Brand")]),
  t("service", "Services", ["Services"], ["service", "hour"], [text("Duration")]),
  t("custom", "Custom business", [], ["piece"]),
];
