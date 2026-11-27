// Hàng đợi ghi khi mất mạng (IndexedDB). Mỗi thao tác mang client_op_id cố định:
// gửi lại bao nhiêu lần, database cũng chỉ ghi một lần (ràng buộc UNIQUE).
import { useEffect, useState } from 'react';
import { finance } from './supabase';

const DB = 'nha-minh-offline';
const STORE = 'outbox';

export interface QueuedTransaction {
  client_op_id: string;
  kind: 'insert_transaction';
  payload: Record<string, unknown>;
  queued_at: string;
  last_error?: string;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Trình duyệt không hỗ trợ lưu tạm')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'client_op_id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function enqueue(item: QueuedTransaction): Promise<void> { await tx('readwrite', (s) => s.put(item)); emit(); }
export async function listQueue(): Promise<QueuedTransaction[]> { return tx('readonly', (s) => s.getAll() as IDBRequest<QueuedTransaction[]>); }
async function remove(id: string) { await tx('readwrite', (s) => s.delete(id)); }

/** Có phải lỗi mạng (nên xếp hàng) chứ không phải lỗi dữ liệu? */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = (e as { message?: string })?.message ?? '';
  return /Failed to fetch|NetworkError|Load failed|network/i.test(msg);
}

let flushing = false;
/** Gửi các thao tác đang chờ. Trả về số thao tác đã đồng bộ. */
export async function flushQueue(): Promise<number> {
  if (flushing || (typeof navigator !== 'undefined' && !navigator.onLine)) return 0;
  flushing = true;
  let done = 0;
  try {
    for (const item of await listQueue()) {
      const { error } = await finance().from('transactions').insert({ ...item.payload, client_op_id: item.client_op_id, source: 'offline' });
      const code = (error as { code?: string } | null)?.code;
      if (!error || code === '23505') { await remove(item.client_op_id); done++; continue; }   // 23505 = đã ghi từ lần trước
      if (isNetworkError(error)) break;
      await tx('readwrite', (s) => s.put({ ...item, last_error: error.message }));   // lỗi dữ liệu: giữ lại để người dùng xem
    }
  } finally { flushing = false; emit(); }
  return done;
}

/** Số thao tác đang chờ + tự đồng bộ khi có mạng lại. */
export function useOutbox() {
  const [items, setItems] = useState<QueuedTransaction[]>([]);
  useEffect(() => {
    const refresh = () => { listQueue().then(setItems, () => setItems([])); };
    listeners.add(refresh); refresh();
    const online = () => { flushQueue().catch(() => {}); };
    window.addEventListener('online', online);
    flushQueue().catch(() => {});
    return () => { listeners.delete(refresh); window.removeEventListener('online', online); };
  }, []);
  return { items, flush: flushQueue, discard: async (id: string) => { await remove(id); emit(); } };
}
