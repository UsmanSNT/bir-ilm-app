"use client";

/**
 * Moderator va admin belgisi: ism yonidagi qalqon. Rol serverdan keladi — belgini o'ziga qo'yib bo'lmaydi.
 * Ism tugma ichida bo'lgan joylarda oddiy ko'rinish; `explain` bilan bosilganda izoh chiqadi.
 */
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { USER_ROLE_LABELS, type UserRole } from "@/shared/contract/roles";

const EXPLAIN: Record<Exclude<UserRole, "user">, string> = {
  moderator: "Bir Ilm moderatori: post va izohlar tartibini kuzatadi.",
  admin: "Bir Ilm jamoasi: saytni boshqaradi.",
};

function Shield({ size }: { size: number }) {
  return (
    <svg className="role-shield" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 1.5 3.5 4.7v6.6c0 5.3 3.6 9.6 8.5 11.2 4.9-1.6 8.5-5.9 8.5-11.2V4.7z" />
      <path d="m8 12 2.8 2.8L16 9.5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Eski server javobida `role` bo'lmasligi mumkin — unda belgi chiqmaydi. */
export function RoleBadge({ role, size = 16, explain = false }: { role?: UserRole; size?: number; explain?: boolean }) {
  if (role !== "moderator" && role !== "admin") return null;
  const label = USER_ROLE_LABELS[role];
  if (!explain) return <span className={`role-badge is-${role}`} role="img" aria-label={label} title={label}><Shield size={size} /></span>;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={`role-badge is-${role}`} aria-label={label} title={label}><Shield size={size} /></button>
      </PopoverTrigger>
      <PopoverContent className="role-badge-pop" side="top" sideOffset={6} collisionPadding={12}>
        <RoleChip role={role} />
        <p>{EXPLAIN[role]}</p>
      </PopoverContent>
    </Popover>
  );
}

/** Profildagi yozuvli belgi: qalqon + «Moderator» / «Admin». */
export function RoleChip({ role }: { role?: UserRole }) {
  if (role !== "moderator" && role !== "admin") return null;
  return <span className={`role-chip is-${role}`}><Shield size={15} />{USER_ROLE_LABELS[role]}</span>;
}
