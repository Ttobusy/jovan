/**
 * Role based permissions.
 *
 * The UI uses this to decide what to render. The SERVER uses this to decide
 * what to allow: every server action and every reporting RPC re-checks the
 * caller's role for the business in question. Hiding a button is never the
 * security boundary.
 */

export const ROLES = ["owner", "manager", "sales"] as const;
export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = { sales: 1, manager: 2, owner: 3 };

export const CAPABILITIES = [
  // sales
  "sales.create",
  "sales.view",
  "sales.void",
  "sales.viewCost",
  "sales.discount",
  // inventory
  "inventory.view",
  "inventory.viewCost",
  "inventory.edit",
  "inventory.adjust",
  "inventory.delete",
  // expenses
  "expenses.view",
  "expenses.create",
  "expenses.void",
  // debts
  "debts.view",
  "debts.create",
  "debts.pay",
  "debts.delete",
  // reports
  "reports.view",
  "reports.profit",
  "reports.export",
  // dashboard
  "dashboard.profitCards",
  // settings & customisation
  "settings.view",
  "settings.edit",
  "settings.modules",
  // payroll and connections
  "payroll.manage",
  "import.run",
  "keys.manage",
  // team
  "team.view",
  "team.manage",
  // billing
  "billing.view",
  "billing.manage",
  // audit
  "audit.view",
  // super admin
  "admin.all",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

/** Minimum role required for each capability. */
const MINIMUM_ROLE: Record<Capability, Role> = {
  "sales.create": "sales",
  "sales.view": "sales",
  "sales.void": "manager",
  "sales.viewCost": "manager",
  "sales.discount": "manager",

  "inventory.view": "sales",
  "inventory.viewCost": "manager",
  "inventory.edit": "manager",
  "inventory.adjust": "manager",
  "inventory.delete": "owner",

  "expenses.view": "manager",
  "expenses.create": "manager",
  "expenses.void": "manager",

  "debts.view": "sales",
  "debts.create": "manager",
  "debts.pay": "sales",
  "debts.delete": "owner",

  "reports.view": "sales",
  "reports.profit": "manager",
  "reports.export": "manager",

  "dashboard.profitCards": "manager",

  "settings.view": "manager",
  "settings.edit": "owner",
  "settings.modules": "owner",

  "payroll.manage": "owner",
  "import.run": "manager",
  "keys.manage": "owner",

  "team.view": "sales",
  "team.manage": "owner",

  "billing.view": "owner",
  "billing.manage": "owner",

  "audit.view": "manager",

  "admin.all": "owner",
};

export function atLeast(role: Role | null | undefined, minimum: Role): boolean {
  if (!role) return false;
  return RANK[role] >= RANK[minimum];
}

export function can(role: Role | null | undefined, capability: Capability): boolean {
  if (!role) return false;
  // Super-admin style capability is only granted to owners of the business;
  // platform super admins are handled separately in the admin panel.
  return atLeast(role, MINIMUM_ROLE[capability]);
}

export function canAll(role: Role | null | undefined, capabilities: Capability[]): boolean {
  return capabilities.every((c) => can(role, c));
}

export class PermissionError extends Error {
  readonly status = 403;
  constructor(capability: Capability, role?: Role | null) {
    super(`You need a higher role to do that (missing: ${capability}, you are: ${role ?? "signed out"})`);
    this.name = "PermissionError";
  }
}

/** Throw inside a server action when the caller may not perform `capability`. */
export function assertCan(role: Role | null | undefined, capability: Capability): void {
  if (!can(role, capability)) throw new PermissionError(capability, role);
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  sales: "Sales Staff",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: "Full access including billing, team and settings",
  manager: "Everything except billing and removing the owner",
  sales: "Record sales and take payments. No profit, costs or settings.",
};
