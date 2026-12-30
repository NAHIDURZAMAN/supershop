/**
 * Sales made while the server can't be reached wait here, in this browser, and are sent when it is back.
 * Each carries its own key, so one that did get through is never charged twice.
 */
import { api, ApiError, type NewSale } from "@/api";

export interface Waiting {
  sale: NewSale;
  total: number;
  /** Why the server refused it; it then waits for a person. */
  error?: string;
}

const KEY = "offlineSales";
export const waiting = (): Waiting[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Waiting[];
  } catch {
    return [];
  }
};
const save = (list: Waiting[]) => {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event("offline-sales"));
};
export const queueSale = (entry: Waiting) => save([...waiting(), entry]);
export const discardSale = (clientKey: string) => save(waiting().filter((w) => w.sale.clientKey !== clientKey));

/** True when the request never reached a working server. */
export const unreachable = (err: unknown) => !(err instanceof ApiError) || err.status >= 502;

let sending = false;
/** Sends what is waiting, oldest first. `retry` also sends the ones refused before. */
export async function sendWaiting(retry = false) {
  if (sending) return;
  sending = true;
  try {
    for (const entry of waiting()) {
      if (entry.error && !retry) continue;
      try {
        await api.sell(entry.sale);
        discardSale(entry.sale.clientKey);
      } catch (err) {
        if (unreachable(err) || (err as ApiError).status === 401) return;
        const message = err instanceof Error ? err.message : String(err);
        save(waiting().map((w) => (w.sale.clientKey === entry.sale.clientKey ? { ...w, error: message } : w)));
      }
    }
  } finally {
    sending = false;
  }
}
