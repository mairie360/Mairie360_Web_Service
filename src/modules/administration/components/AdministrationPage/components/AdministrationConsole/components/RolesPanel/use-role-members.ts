import { useEffect, useState } from "react";

import { administrationApi, type AdministrationRole } from '@/modules/administration/lib/administration-api';

/** Number of accounts holding the role (the list filtered by role, one row read for its total). */
export async function holdersOf(role: Pick<AdministrationRole, "id">) {
  const page = await administrationApi.listUsers({ roleId: role.id, pageSize: 1 });
  return page.total;
}

/**
 * MAIR-1383 (« Membres » column of the artifact): the holders of each role, read in parallel once the roles are
 * known. The BFF gives no count with the roles, and a mairie has a handful of them; a failed read leaves « — ».
 */
export function useRoleMembers(roles: AdministrationRole[] | null): Record<number, number | null> {
  const [counts, setCounts] = useState<Record<number, number | null>>({});
  const key = roles?.map((role) => role.id).join(",") ?? "";
  useEffect(() => {
    if (!key) return;
    let current = true;
    const ids = key.split(",").map(Number);
    void Promise.all(ids.map(async (id) => {
      try { return [id, await holdersOf({ id })] as const; } catch { return [id, null] as const; }
    })).then((entries) => { if (current) setCounts(Object.fromEntries(entries)); });
    return () => { current = false; };
  }, [key]);
  return counts;
}
