export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const json = typeof init.body === "string";
  const res = await fetch(`/api${path}`, { ...init, headers: json ? { "Content-Type": "application/json" } : undefined });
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

export const PERMISSIONS = ["sales.create", "sales.discount", "sales.view_all", "sales.void", "products.manage", "settings.manage", "users.manage"] as const;
export type Permission = (typeof PERMISSIONS)[number];
export type Module = "discounts" | "tax" | "customers";

export interface User {
  id: string;
  username: string;
  name: string;
  roleId: string;
  role: string;
  isOwner: boolean;
  permissions: Permission[];
  active: boolean;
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
}
export interface Business extends Profile {
  id: string;
  logoUrl: string | null;
  categories: Category[];
  attributes: ProductField[];
  paymentMethods: PaymentMethod[];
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
  brand: { name: string; language: "en" | "bn"; logoUrl: string | null } | null;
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
}
export type ProductInput = Omit<Product, "id" | "imageUrl">;

export interface NewSale {
  clientKey: string;
  items: { id: string; quantity: number }[];
  total: number;
  discount: number;
  methodId: string;
  received: number;
  customerName: string;
  customerPhone: string;
}
export interface Sale {
  id: string;
  memoNo: number;
  date: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  subtotal: number;
  discount: number;
  taxName: string;
  taxRate: number;
  taxInclusive: boolean;
  tax: number;
  total: number;
  method: string;
  isCash: boolean;
  received: number;
  change: number;
  cashier: string;
  voidedAt: string | null;
  voidReason: string | null;
  items: { name: string; unitPrice: number; quantity: number; subtotal: number }[];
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
  addMethod: (method: { name: string; isCash: boolean }) => request("/business/payment-methods", send("POST", method)),
  updateMethod: (id: string, patch: Partial<Omit<PaymentMethod, "id">>) => request(`/business/payment-methods/${id}`, send("PATCH", patch)),
  removeMethod: (id: string) => request(`/business/payment-methods/${id}`, send("DELETE")),

  products: (manage = false) => request<Product[]>(`/products${manage ? "?manage=true" : ""}`),
  createProduct: (input: ProductInput) => request<Product>("/products", send("POST", input)),
  updateProduct: (id: string, patch: Partial<ProductInput>) => request<Product>(`/products/${id}`, send("PATCH", patch)),
  removeProduct: (id: string) => request(`/products/${id}`, send("DELETE")),
  uploadImage: (id: string, file: File) => request<Product>(`/products/${id}/image`, form(file)),
  removeImage: (id: string) => request<Product>(`/products/${id}/image`, send("DELETE")),

  sell: (sale: NewSale) => request<Sale>("/sales", send("POST", sale)),
  sales: (from: string, to: string) => request<{ today: string; sales: Sale[] }>(`/sales?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`),
  voidSale: (id: string, reason: string) => request<Sale>(`/sales/${id}/void`, send("POST", { reason })),

  users: () => request<User[]>("/users"),
  createUser: (input: { username: string; name: string; password: string; roleId: string }) => request<User>("/users", send("POST", input)),
  updateUser: (id: string, patch: { name?: string; roleId?: string; active?: boolean; password?: string }) => request<User>(`/users/${id}`, send("PATCH", patch)),
  roles: () => request<Role[]>("/roles"),
  createRole: (role: { name: string; permissions: Permission[] }) => request("/roles", send("POST", role)),
  updateRole: (id: string, patch: { name?: string; permissions?: Permission[] }) => request(`/roles/${id}`, send("PATCH", patch)),
  removeRole: (id: string) => request(`/roles/${id}`, send("DELETE")),
};
