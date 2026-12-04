export type AccountRole = 'citizen' | 'court';

export function normalizeAccountRole(value: unknown): AccountRole {
  return value === 'court' ? 'court' : 'citizen';
}

export interface ResolveAccountRoleInput {
  profileExists: boolean;
  existingRole?: unknown;
  requestedRole?: AccountRole | null;
}

/**
 * Resolves the authoritative role for a Firebase user.
 * Existing Firestore profiles retain their stored role so sign-in never overwrites
 * an established account; brand-new profiles adopt the selected registration role
 * (defaulting to 'citizen' when unspecified).
 */
export function resolveAccountRole({
  profileExists,
  existingRole,
  requestedRole,
}: ResolveAccountRoleInput): AccountRole {
  if (profileExists) {
    return normalizeAccountRole(existingRole);
  }
  return normalizeAccountRole(requestedRole);
}

