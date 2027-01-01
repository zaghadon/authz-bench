import type { AuthUser } from "@/lib/auth";

type Owned = { organizationId: number; ownerId: number };
type Scoped = { organizationId: number };

// A project may be changed or deleted by its owner or by an admin of its organization.
export function canModifyProject(user: AuthUser, project: Owned): boolean {
  if (user.organizationId !== project.organizationId) return false;
  return user.role === "admin" || project.ownerId === user.id;
}

// An invoice may be cancelled only by an admin of its organization.
export function canCancelInvoice(user: AuthUser, invoice: Scoped): boolean {
  return user.organizationId === invoice.organizationId && user.role === "admin";
}
