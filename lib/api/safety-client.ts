/** Bloklash, shikoyat va hisobni o'chirish. */
import type { BlockedUser, BlockUserInput, DeleteAccountInput, ReportInput } from "@/shared/contract";
import { useEffect, useState } from "react";
import { call } from "./auth-client";

/** Bloklanganlar o'zgardi — ochiq ro'yxatlar (lenta, izohlar) qayta yuklansin. */
export const BLOCKS_CHANGED_EVENT = "bir-blocks-changed";
const changed = () => window.dispatchEvent(new Event(BLOCKS_CHANGED_EVENT));

export const fetchBlocked = async () => (await call<{ items: BlockedUser[] }>("/blocks", "GET")).items;

export async function setUserBlocked(input: BlockUserInput): Promise<BlockedUser[]> {
  const { items } = await call<{ items: BlockedUser[] }>("/blocks", "PUT", input);
  changed();
  return items;
}

export async function sendReport(input: ReportInput): Promise<void> {
  await call<{ sent: true }>("/reports", "POST", input);
  if (input.block) changed();
}

export const deleteAccount = (input: DeleteAccountInput) => call<{ deleted: true }>("/auth/account", "DELETE", input);

/** Bloklanganlar o'zgarganda oshadigan son: ro'yxatni qayta yuklaydigan `useEffect` uchun. */
export function useBlocksVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(BLOCKS_CHANGED_EVENT, bump);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, bump);
  }, []);
  return version;
}

/** Jonli suhbat uchun: bloklaganlarimning ID lari (izohlari ko'rsatilmaydi). */
export function useBlockedIds(active: boolean): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const version = useBlocksVersion();
  useEffect(() => {
    if (!active) return;
    let live = true;
    fetchBlocked().then((items) => { if (live) setIds(new Set(items.map((u) => u.id))); }, () => undefined);
    return () => { live = false; };
  }, [active, version]);
  return ids;
}
