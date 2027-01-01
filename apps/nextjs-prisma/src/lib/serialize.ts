import type { AuthUser } from "@/lib/auth";
import type { Invoice, Payment, Project } from "@/generated/prisma/client";

export function serializeUser(user: AuthUser) {
  return {
    id: user.id,
    organization_id: user.organizationId,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

export function serializeProject(project: Project) {
  return {
    id: project.id,
    organization_id: project.organizationId,
    owner_id: project.ownerId,
    name: project.name,
    description: project.description,
    created_at: project.createdAt.toISOString(),
    updated_at: project.updatedAt.toISOString(),
  };
}

export function serializeInvoice(invoice: Invoice) {
  return {
    id: invoice.id,
    organization_id: invoice.organizationId,
    project_id: invoice.projectId,
    description: invoice.description,
    amount_cents: invoice.amountCents,
    paid_cents: invoice.paidCents,
    currency: invoice.currency,
    status: invoice.status,
    created_at: invoice.createdAt.toISOString(),
    updated_at: invoice.updatedAt.toISOString(),
  };
}

export function serializePayment(payment: Payment) {
  return {
    id: payment.id,
    organization_id: payment.organizationId,
    invoice_id: payment.invoiceId,
    amount_cents: payment.amountCents,
    idempotency_key: payment.idempotencyKey,
    created_by: payment.createdById,
    created_at: payment.createdAt.toISOString(),
  };
}
