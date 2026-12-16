export type FeedingPayload = {
  clientId: string;
  date: string;
  time: string;
  baia: number;
  initialWeight: number;
  finalWeight: number;
  headCount: number | null;
  feedPricePerKg: number;
  feedType: "adaptacao" | "crescimento" | "terminacao" | null;
  observation: string | null;
};

const STORAGE_KEY = "tratocontrole.pending-feedings";

function readQueue(): FeedingPayload[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: FeedingPayload[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  window.dispatchEvent(new CustomEvent("tratocontrole:queue-changed"));
}

export function getPendingFeedings() {
  return readQueue();
}

export function enqueueFeeding(payload: FeedingPayload) {
  const queue = readQueue().filter(item => item.clientId !== payload.clientId);
  queue.push(payload);
  writeQueue(queue);
}

export function removePendingFeeding(clientId: string) {
  writeQueue(readQueue().filter(item => item.clientId !== clientId));
}

export function makeClientId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `offline-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}
