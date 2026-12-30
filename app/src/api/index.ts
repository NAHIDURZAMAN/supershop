export class ApiError extends Error {
  constructor(public status: number, message: string) {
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
    throw new ApiError(res.status, body?.error?.message ?? `Request failed (${res.status})`);
  }
  return body.data as T;
}
const send = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export interface User {
  id: string;
  username: string;
  name: string;
  role: "ADMIN" | "CASHIER";
  active?: boolean;
}

export type FoodCategory = "cakes" | "drinks" | "snacks" | "meals" | "fruits";
export interface FoodItem {
  id: string;
  name: string;
  nameEn: string;
  category: FoodCategory;
  unitPrice: number;
  icon: string;
  imageUrl: string | null;
  active: boolean;
}
export type FoodInput = Pick<FoodItem, "name" | "nameEn" | "category" | "unitPrice" | "icon" | "active">;

export type Method = "CASH" | "BKASH" | "NAGAD" | "CARD";
export const METHODS: Record<Method, string> = { CASH: "Cash", BKASH: "bKash", NAGAD: "Nagad", CARD: "Card" };

export interface NewSale {
  clientKey: string;
  items: { id: string; quantity: number }[];
  total: number;
  discount: number;
  method: Method;
  received: number;
  customerName: string;
  customerPhone: string;
}
export interface Sale extends Omit<NewSale, "items" | "clientKey"> {
  id: string;
  memoNo: number;
  date: string;
  createdAt: string;
  subtotal: number;
  change: number;
  cashier: string;
  voidedAt: string | null;
  voidReason: string | null;
  items: { name: string; unitPrice: number; quantity: number; subtotal: number }[];
}
export interface Shop {
  name: string;
  address: string;
  phone: string;
  footer: string;
}

export const api = {
  me: () => request<User>("/auth/me"),
  login: (username: string, password: string) => request<User>("/auth/login", send("POST", { username, password })),
  logout: () => request<null>("/auth/logout", send("POST")),

  menu: (manage = false) => request<FoodItem[]>(`/menu${manage ? "?manage=true" : ""}`),
  createFood: (input: FoodInput) => request<FoodItem>("/menu", send("POST", input)),
  updateFood: (id: string, patch: Partial<FoodInput>) => request<FoodItem>(`/menu/${id}`, send("PATCH", patch)),
  removeFood: (id: string) => request(`/menu/${id}`, send("DELETE")),
  uploadImage: (id: string, file: File) => {
    const form = new FormData();
    form.append("image", file);
    return request<FoodItem>(`/menu/${id}/image`, { method: "POST", body: form });
  },
  removeImage: (id: string) => request<FoodItem>(`/menu/${id}/image`, send("DELETE")),

  sell: (sale: NewSale) => request<Sale>("/sales", send("POST", sale)),
  sales: (from: string, to: string) => request<{ today: string; sales: Sale[] }>(`/sales?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`),
  voidSale: (id: string, reason: string) => request<Sale>(`/sales/${id}/void`, send("POST", { reason })),

  users: () => request<User[]>("/users"),
  createUser: (input: { username: string; name: string; password: string; role: User["role"] }) => request<User>("/users", send("POST", input)),
  updateUser: (id: string, patch: { name?: string; role?: User["role"]; active?: boolean; password?: string }) => request<User>(`/users/${id}`, send("PATCH", patch)),

  shop: () => request<Shop>("/shop"),
  saveShop: (shop: Shop) => request<Shop>("/shop", send("PUT", shop)),
};
