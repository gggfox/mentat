export const ROLE_STORAGE_PREFIX = "mentat.role.";

export function hasCachedAdminRole(storage: Pick<Storage, "length" | "key" | "getItem">): boolean {
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(ROLE_STORAGE_PREFIX) && storage.getItem(key) === "admin") return true;
    }
  } catch {
    return false;
  }
  return false;
}
