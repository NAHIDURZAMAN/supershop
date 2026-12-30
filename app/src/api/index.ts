export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

/** The branch this computer is working in; the server checks it. */
export const chosenBranch = () => {
  try {
    return localStorage.getItem("branch") ?? "";
  } catch {
    return "";
  }
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const json = typeof init.body === "string";
  const branch = chosenBranch();
  const res = await fetch(`/api${path}`, { ...init, headers: { ...(json && { "Content-Type": "application/json" }), ...(branch && { "x-branch": branch }) } });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    // The session ran out: back to the sign-in screen.
    if (res.status === 401 && !path.startsWith("/auth/")) window.dispatchEvent(new Event("signed-out"));
    throw new ApiError(res.status, body?.error?.message ?? `Request failed (${res.status})`, body?.error?.code);
  }
  return body.data as T;
}
const send = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
const form = (file: File): RequestInit => {
  const data = new FormData();
  data.append("image", file);
  return { method: "POST", body: data };
};

export const PERMISSIONS = [
  "sales.create", "sales.discount", "sales.price", "sales.view_all", "sales.void", "sales.refund",
  "products.manage", "inventory.manage", "purchases.manage", "customers.manage", "expenses.manage",
  "reports.view", "settings.manage", "users.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type Module =
  | "discounts" | "tax" | "customers" | "inventory" | "purchases" | "expenses" | "quotes" | "shifts"
  | "loyalty" | "batches" | "serials" | "prescriptions" | "restaurant" | "branches";

export interface User {
  id: string;
  username: string;
  name: string;
  roleId: string;
  role: string;
  isOwner: boolean;
  permissions: Permission[];
  active: boolean;
  branchId: string | null;
}
export interface Role {
  id: string;
  name: string;
  isOwner: boolean;
  permissions: Permission[];
  users: number;
}

export interface Profile {
  name: string;
  type: string;
  description: string;
  address: string;
  city: string;
  country: string;
  postalCode: string;
  phone: string;
  email: string;
  website: string;
  registrationNo: string;
  taxId: string;
  openingHours: string;
  currency: string;
  currencySymbol: string;
  decimals: number;
  language: "en" | "bn";
  numberLocale: string;
  timeZone: string;
  dateFormat: string;
  hour12: boolean;
  units: string[];
  modules: Module[];
  taxName: string;
  taxRate: number;
  taxInclusive: boolean;
  receiptTitle: string;
  receiptFooter: string;
  receiptWidth: number;
  receiptShowCashier: boolean;
  brandColor: string;
  allowNegativeStock: boolean;
  loyaltyEarn: number;
  loyaltyValue: number;
  tables: string[];
}
export interface Branch {
  id: string;
  name: string;
  address: string;
  phone: string;
  active: boolean;
}
export interface Batch {
  id: string;
  productId: string;
  product: string;
  batchNo: string;
  expiry: string | null;
  quantity: number;
}
export interface Ticket {
  id: string;
  tableName: string;
  items: { name: string; quantity: number }[];
  status: "new" | "ready" | "served";
  userName: string;
  createdAt: string;
}
export interface Category {
  id: string;
  name: string;
}
export type FieldType = "text" | "number" | "date" | "choice";
export interface ProductField {
  id: string;
  label: string;
  type: FieldType;
  options: string[];
}
export interface PaymentMethod {
  id: string;
  name: string;
  isCash: boolean;
  active: boolean;
  accountNo: string;
  accountName: string;
  instructions: string;
  qrUrl: string | null;
  showOnReceipt: boolean;
}
export interface Business extends Profile {
  id: string;
  logoUrl: string | null;
  categories: Category[];
  attributes: ProductField[];
  paymentMethods: PaymentMethod[];
  branches: Branch[];
  hasSales: boolean;
}

export interface Template {
  id: string;
  name: string;
  categories: string[];
  units: string[];
  fields: { label: string; type: FieldType; options?: string[] }[];
  modules: Module[];
}
export interface SetupStatus {
  needed: boolean;
  templates: Template[];
  brand: { name: string; language: "en" | "bn"; logoUrl: string | null; brandColor: string } | null;
}
export interface SetupInput {
  business: Partial<Profile>;
  categories: string[];
  fields: { label: string; type: FieldType; options: string[] }[];
  paymentMethods: { name: string; isCash: boolean }[];
  owner: { name: string; username: string; password: string };
}

export interface Product {
  id: string;
  name: string;
  searchText: string;
  categoryId: string | null;
  unit: string;
  unitPrice: number;
  attributes: Record<string, string | number>;
  icon: string;
  imageUrl: string | null;
  active: boolean;
  sku: string;
  barcode: string | null;
  costPrice: number;
  weighed: boolean;
  trackStock: boolean;
  stock: number;
  minStock: number;
  parentId: string | null;
  variant: string;
  wholesalePrice: number;
  packName: string;
  packSize: number;
  serialTracked: boolean;
  warrantyMonths: number;
  batchTracked: boolean;
  bundle: boolean;
  needsPrescription: boolean;
  parts: { productId: string; quantity: number }[];
}
export type ProductInput = Omit<Product, "id" | "imageUrl" | "stock" | "bundle"> & { openingStock?: number; batchNo?: string; expiry?: string };

export interface NewSale {
  clientKey: string;
  items: { id: string; quantity: number; price?: number; discount: number; serials?: string[] }[];
  tableName?: string;
  prescription?: string;
  usePoints?: number;
  soldAt?: string;
  total: number;
  discount: number;
  payments: { methodId: string; amount: number; reference?: string }[];
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  heldId: string | null;
}
export interface Sale {
  id: string;
  memoNo: number;
  date: string;
  createdAt: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string;
  subtotal: number;
  discount: number;
  taxName: string;
  taxRate: number;
  taxInclusive: boolean;
  tableName: string;
  prescription: string;
  pointsEarned: number;
  pointsUsed: number;
  tax: number;
  total: number;
  method: string;
  received: number;
  change: number;
  paid: number;
  due: number;
  cashier: string;
  voidedAt: string | null;
  voidReason: string | null;
  items: { id: string; name: string; unitPrice: number; quantity: number; discount: number; subtotal: number; returned: number; serials: string[]; warrantyUntil: string | null }[];
  payments: { kind: string; method: string; amount: number; reference: string; createdAt: string }[];
  returns: { amount: number; refunded: number; reason: string; userName: string; createdAt: string }[];
}
export interface Held {
  id: string;
  kind: "hold" | "quote";
  tableName: string;
  label: string;
  customerId: string | null;
  customerName: string;
  cart: { items: { id: string; name: string; unitPrice: number; quantity: number; discount: number }[]; discount: number };
  total: number;
  userName: string;
  createdAt: string;
}
export interface Contact {
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}
export interface Customer extends Contact {
  wholesale: boolean;
  discountPercent: number;
  points: number;
  id: string;
  purchases: number;
  due: number;
  memos: number;
}
export interface Supplier extends Contact {
  id: string;
  purchases: number;
  due: number;
}
export interface Purchase {
  id: string;
  number: number;
  supplierId: string;
  supplier: string;
  status: "ordered" | "received";
  date: string;
  reference: string;
  note: string;
  total: number;
  paid: number;
  items: { id: string; productId: string; name: string; quantity: number; unitCost: number; returned: number; batchNo: string; expiry: string | null }[];
}
export interface Movement {
  id: string;
  product: string;
  quantity: number;
  type: string;
  note: string;
  userName: string;
  createdAt: string;
}
export interface Expense {
  id: string;
  category: string;
  amount: number;
  method: string;
  note: string;
  date: string;
  userName: string;
  voided: boolean;
}
export interface Shift {
  id: string;
  userName: string;
  openedAt: string;
  openingCash: number;
  closedAt: string | null;
  expectedCash: number;
  countedCash: number | null;
  note: string;
}
export interface Report {
  from: string;
  to: string;
  summary: { sales: number; memos: number; discount: number; tax: number; returns: number; newDue: number; cost: number; expenses: number; grossProfit: number; netProfit: number; linesWithoutCost: number };
  byDay: { name: string; sales: number; memos: number }[];
  byMethod: { name: string; amount: number }[];
  byCashier: { name: string; sales: number; memos: number }[];
  byCategory: { name: string; quantity: number; sales: number }[];
  products: { name: string; quantity: number; sales: number; cost: number }[];
  expenses: { name: string; amount: number }[];
}
export interface Dashboard {
  today: { sales: number; memos: number };
  week: number;
  month: Report["summary"];
  trend: { date: string; sales: number }[];
  top: { name: string; quantity: number; sales: number }[];
  methods: { name: string; amount: number }[];
  lowStock: { name: string; stock: number }[];
  expiring: { name: string; batchNo: string; expiry: string; quantity: number }[];
  slow: string[];
  products: number;
  customers: number;
  stockValue: number;
  due: number;
  activity: { userName: string; action: string; detail: string; createdAt: string }[];
}
export interface AuditEntry {
  id: string;
  userName: string;
  action: string;
  detail: string;
  createdAt: string;
}

export const api = {
  setupStatus: () => request<SetupStatus>("/setup"),
  setup: (input: SetupInput) => request<User>("/setup", send("POST", input)),
  me: () => request<User>("/auth/me"),
  login: (username: string, password: string) => request<User>("/auth/login", send("POST", { username, password })),
  logout: () => request("/auth/logout", send("POST")),
  changePassword: (current: string, next: string) => request("/auth/password", send("POST", { current, next })),

  business: () => request<Business>("/business"),
  saveBusiness: (patch: Partial<Profile>) => request<Business>("/business", send("PATCH", patch)),
  uploadLogo: (file: File) => request<Business>("/business/logo", form(file)),
  removeLogo: () => request<Business>("/business/logo", send("DELETE")),
  addCategory: (name: string) => request("/business/categories", send("POST", { name })),
  renameCategory: (id: string, name: string) => request(`/business/categories/${id}`, send("PATCH", { name })),
  removeCategory: (id: string) => request(`/business/categories/${id}`, send("DELETE")),
  addField: (field: { label: string; type: FieldType; options: string[] }) => request("/business/attributes", send("POST", field)),
  removeField: (id: string) => request(`/business/attributes/${id}`, send("DELETE")),
  addMethod: (method: Partial<Omit<PaymentMethod, "id">> & { name: string }) => request("/business/payment-methods", send("POST", method)),
  updateMethod: (id: string, patch: Partial<Omit<PaymentMethod, "id">>) => request(`/business/payment-methods/${id}`, send("PATCH", patch)),
  uploadQr: (id: string, file: File) => request(`/business/payment-methods/${id}/qr`, form(file)),
  removeQr: (id: string) => request(`/business/payment-methods/${id}/qr`, send("DELETE")),
  saveBranch: (id: string | null, b: Omit<Branch, "id">) => request(`/business/branches${id ? `/${id}` : ""}`, send(id ? "PATCH" : "POST", b)),
  batches: () => request<Batch[]>("/inventory/batches"),
  transfer: (body: { productId: string; toBranchId: string; quantity: number }) => request("/inventory/transfer", send("POST", body)),
  kitchen: () => request<Ticket[]>("/kitchen"),
  sendToKitchen: (tableName: string, items: Ticket["items"]) => request("/kitchen", send("POST", { tableName, items })),
  ticketStatus: (id: string, status: Ticket["status"]) => request(`/kitchen/${id}/status`, send("POST", { status })),
  removeMethod: (id: string) => request(`/business/payment-methods/${id}`, send("DELETE")),

  products: (manage = false) => request<Product[]>(`/products${manage ? "?manage=true" : ""}`),
  createProduct: (input: ProductInput) => request<Product>("/products", send("POST", input)),
  updateProduct: (id: string, patch: Partial<ProductInput>) => request<Product>(`/products/${id}`, send("PATCH", patch)),
  removeProduct: (id: string) => request(`/products/${id}`, send("DELETE")),
  uploadImage: (id: string, file: File) => request<Product>(`/products/${id}/image`, form(file)),
  removeImage: (id: string) => request<Product>(`/products/${id}/image`, send("DELETE")),

  sell: (sale: NewSale) => request<Sale>("/sales", send("POST", sale)),
  sales: (from: string, to: string) => request<{ today: string; sales: Sale[] }>(`/sales?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`),
  searchSales: (q: string, due: boolean) => request<{ sales: Sale[] }>(`/sales?${new URLSearchParams({ ...(q && { q }), ...(due && { due: "true" }) })}`),
  voidSale: (id: string, reason: string) => request<Sale>(`/sales/${id}/void`, send("POST", { reason })),
  payDue: (id: string, body: { methodId: string; amount: number }) => request<Sale>(`/sales/${id}/pay`, send("POST", body)),
  returnSale: (id: string, body: { items: { itemId: string; quantity: number }[]; methodId: string; reason: string; restock: boolean }) => request<Sale>(`/sales/${id}/return`, send("POST", body)),

  held: () => request<Held[]>("/held"),
  hold: (body: Pick<Held, "kind" | "label" | "customerId" | "tableName" | "total" | "cart">) => request<Held>("/held", send("POST", body)),
  removeHeld: (id: string) => request(`/held/${id}`, send("DELETE")),

  customers: () => request<Customer[]>("/customers"),
  saveCustomer: (id: string | null, c: Partial<Contact> & { wholesale?: boolean; discountPercent?: number }) => request<Customer>(`/customers${id ? `/${id}` : ""}`, send(id ? "PATCH" : "POST", c)),
  customer: (id: string) => request<{ sales: { id: string; memoNo: number; date: string; total: number; due: number; voided: boolean }[]; payments: { date: string; kind: string; method: string; amount: number }[] }>(`/customers/${id}`),
  payCustomer: (id: string, body: { methodId: string; amount: number }) => request(`/customers/${id}/pay`, send("POST", body)),

  suppliers: () => request<Supplier[]>("/suppliers"),
  saveSupplier: (id: string | null, c: Partial<Contact>) => request(`/suppliers${id ? `/${id}` : ""}`, send(id ? "PATCH" : "POST", c)),
  purchases: () => request<Purchase[]>("/purchases"),
  createPurchase: (body: { supplierId: string; date: string; reference: string; status: string; items: { productId: string; quantity: number; unitCost: number; batchNo?: string; expiry?: string | null }[]; paid: number; methodId?: string }) => request<Purchase>("/purchases", send("POST", body)),
  receivePurchase: (id: string) => request<Purchase>(`/purchases/${id}/receive`, send("POST")),
  payPurchase: (id: string, body: { amount: number; methodId: string }) => request<Purchase>(`/purchases/${id}/pay`, send("POST", body)),
  returnPurchase: (id: string, items: { itemId: string; quantity: number }[]) => request<Purchase>(`/purchases/${id}/return`, send("POST", { items })),
  cancelPurchase: (id: string) => request(`/purchases/${id}`, send("DELETE")),

  movements: () => request<Movement[]>("/inventory/movements"),
  adjustStock: (body: { productId: string; action: string; quantity: number; note: string; batchNo?: string; expiry?: string | null }) => request("/inventory/adjust", send("POST", body)),

  expenses: (from: string, to: string) => request<{ expenses: Expense[]; categories: string[] }>(`/expenses?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`),
  addExpense: (body: { category: string; amount: number; methodId: string; note: string; date?: string }) => request("/expenses", send("POST", body)),
  voidExpense: (id: string) => request(`/expenses/${id}/void`, send("POST")),
  shifts: () => request<{ current: Shift | null; past: Shift[] }>("/shifts"),
  openShift: (openingCash: number) => request("/shifts/open", send("POST", { openingCash })),
  closeShift: (countedCash: number, note: string) => request("/shifts/close", send("POST", { countedCash, note })),

  report: (from: string, to: string) => request<Report>(`/reports?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`),
  dashboard: () => request<Dashboard>("/reports/dashboard"),
  audit: () => request<AuditEntry[]>("/data/audit"),
  exportData: () => request<unknown>("/data/export"),

  importProducts: (rows: Record<string, string>[]) => request<{ created: number; updated: number; errors: string[] }>("/products/import", send("POST", { rows })),
  changePrices: (categoryId: string | null, percent: number) => request<{ updated: number }>("/products/prices", send("POST", { categoryId, percent })),

  users: () => request<User[]>("/users"),
  createUser: (input: { username: string; name: string; password: string; roleId: string }) => request<User>("/users", send("POST", input)),
  updateUser: (id: string, patch: { name?: string; roleId?: string; active?: boolean; password?: string } & { branchId?: string | null }) => request<User>(`/users/${id}`, send("PATCH", patch)),
  roles: () => request<Role[]>("/roles"),
  createRole: (role: { name: string; permissions: Permission[] }) => request("/roles", send("POST", role)),
  updateRole: (id: string, patch: { name?: string; permissions?: Permission[] }) => request(`/roles/${id}`, send("PATCH", patch)),
  removeRole: (id: string) => request(`/roles/${id}`, send("DELETE")),
};
