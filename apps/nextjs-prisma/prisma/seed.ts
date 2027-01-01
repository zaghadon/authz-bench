import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

type Seed = {
  organizations: { id: number; slug: string; name: string }[];
  users: {
    id: number;
    organization_id: number;
    name: string;
    email: string;
    password: string;
    role: string;
  }[];
  projects: {
    id: number;
    organization_id: number;
    owner_id: number;
    name: string;
    description: string;
  }[];
  invoices: {
    id: number;
    organization_id: number;
    project_id: number;
    description: string;
    amount_cents: number;
    paid_cents: number;
    currency: string;
    status: string;
  }[];
  payments: {
    id: number;
    organization_id: number;
    invoice_id: number;
    amount_cents: number;
    idempotency_key: string;
    created_by: number;
  }[];
};

const seedFile = process.env.SEED_FILE ?? "../../seed/seed.json";
const seed = JSON.parse(readFileSync(seedFile, "utf8")) as Seed;

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  if ((await prisma.organization.count()) > 0) {
    console.log("seed: database already has data, skipping");
    return;
  }

  await prisma.organization.createMany({ data: seed.organizations });
  await prisma.user.createMany({
    data: seed.users.map((user) => ({
      id: user.id,
      organizationId: user.organization_id,
      name: user.name,
      email: user.email,
      passwordHash: bcrypt.hashSync(user.password, 10),
      role: user.role,
    })),
  });
  await prisma.project.createMany({
    data: seed.projects.map((project) => ({
      id: project.id,
      organizationId: project.organization_id,
      ownerId: project.owner_id,
      name: project.name,
      description: project.description,
    })),
  });
  await prisma.invoice.createMany({
    data: seed.invoices.map((invoice) => ({
      id: invoice.id,
      organizationId: invoice.organization_id,
      projectId: invoice.project_id,
      description: invoice.description,
      amountCents: invoice.amount_cents,
      paidCents: invoice.paid_cents,
      currency: invoice.currency,
      status: invoice.status,
    })),
  });
  await prisma.payment.createMany({
    data: seed.payments.map((payment) => ({
      id: payment.id,
      organizationId: payment.organization_id,
      invoiceId: payment.invoice_id,
      amountCents: payment.amount_cents,
      idempotencyKey: payment.idempotency_key,
      createdById: payment.created_by,
    })),
  });

  // Rows were inserted with explicit ids, so move each sequence past them.
  for (const table of ["organizations", "users", "projects", "invoices", "payments"]) {
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT MAX(id) FROM ${table}))`,
    );
  }

  console.log(
    `seed: ${seed.organizations.length} organizations, ${seed.users.length} users, ` +
      `${seed.projects.length} projects, ${seed.invoices.length} invoices`,
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
