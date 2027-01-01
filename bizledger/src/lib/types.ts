import type { Role } from "./permissions";

/** Database row types, mirroring supabase/migrations/*.sql */

export type Template = "retail" | "restaurant" | "salon" | "pharmacy" | "services";
export type BusinessStatus = "trial" | "active" | "past_due" | "suspended";
export type PlanCode = "trial" | "monthly" | "yearly";
export type PaymentKind = "cash" | "transfer" | "pos" | "card" | "credit" | "other";
export type PaymentPurpose = "sale" | "part_payment" | "debt_repayment" | "purchase" | "other";
export type SaleStatus = "completed" | "void";
export type PaymentStatus = "paid" | "partial" | "unpaid";
export type DebtDirection = "receivable" | "payable";
export type DebtStatus = "open" | "partial" | "settled";
export type ExpenseRecurrence = "none" | "daily" | "weekly" | "monthly" | "yearly";
export type ProductType = "product" | "service";

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  is_super_admin: boolean;
}

export interface Business {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  template: Template;
  currency: string;
  currency_symbol: string;
  tax_rate: number;
  logo_url: string | null;
  brand_color: string;
  receipt_footer: string | null;
  modules: ModuleSettings;
  dashboard_cards: string[];
  custom_fields: Record<string, unknown>;
  status: BusinessStatus;
  trial_ends_at: string | null;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface ModuleSettings {
  dashboard?: boolean;
  sales?: boolean;
  expenses?: boolean;
  inventory?: boolean;
  debts?: boolean;
  reports?: boolean;
  [key: string]: boolean | undefined;
}

export const DEFAULT_MODULES: ModuleSettings = {
  dashboard: true,
  sales: true,
  expenses: true,
  inventory: true,
  debts: true,
  reports: true,
};

export const DEFAULT_DASHBOARD_CARDS = [
  "sales",
  "grossProfit",
  "netProfit",
  "cashReceived",
  "expenses",
  "owedToMe",
  "iOwe",
  "lowStock",
] as const;

export interface BusinessMember {
  business_id: string;
  user_id: string;
  role: Role;
  created_at: string;
  profile?: Profile | null;
}

export interface Category {
  id: string;
  business_id: string;
  name: string;
  kind: "expense" | "sale" | "product";
  color: string | null;
  icon: string | null;
  archived: boolean;
  sort_order: number;
}

export interface Unit {
  id: string;
  business_id: string;
  name: string;
  sort_order: number;
}

export interface PaymentMethod {
  id: string;
  business_id: string;
  name: string;
  kind: PaymentKind;
  enabled: boolean;
  sort_order: number;
}

export interface Product {
  id: string;
  business_id: string;
  name: string;
  sku: string | null;
  type: ProductType;
  category_id: string | null;
  unit_id: string | null;
  /** Only present for Manager/Owner - column level grants hide it otherwise. */
  cost_price?: number | null;
  selling_price: number;
  track_stock: boolean;
  stock_qty: number;
  low_stock_threshold: number;
  is_active: boolean;
  custom_fields: Record<string, unknown>;
  created_at: string;
}

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

export interface Supplier {
  id: string;
  business_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

export interface Sale {
  id: string;
  business_id: string;
  invoice_no: string;
  customer_id: string | null;
  customer_name: string | null;
  sold_by: string | null;
  sold_at: string;
  subtotal: number;
  discount_total: number;
  tax_amount: number;
  total: number;
  amount_paid: number;
  cost_total?: number;
  payment_status: PaymentStatus;
  status: SaleStatus;
  method_name: string | null;
  method_kind: PaymentKind | null;
  is_credit: boolean;
  notes: string | null;
  voided_at: string | null;
  void_reason: string | null;
}

export interface SaleItem {
  id: string;
  business_id: string;
  sale_id: string;
  product_id: string | null;
  name: string;
  sku: string | null;
  qty: number;
  unit_price: number;
  unit_discount: number;
  unit_cost?: number;
  line_total: number;
  line_cost?: number;
}

export interface Payment {
  id: string;
  business_id: string;
  direction: "in" | "out";
  sale_id: string | null;
  debt_id: string | null;
  purchase_id: string | null;
  amount: number;
  paid_at: string;
  method_name: string;
  method_kind: PaymentKind;
  payment_kind?: PaymentPurpose;
  note: string | null;
  voided_at: string | null;
}

export interface Expense {
  id: string;
  business_id: string;
  category_id: string | null;
  category_name: string | null;
  amount: number;
  description: string | null;
  spent_at: string;
  recurrence: ExpenseRecurrence;
  next_due_at: string | null;
  receipt_url: string | null;
  paid_by: string | null;
  status: "recorded" | "void";
  voided_at: string | null;
  void_reason: string | null;
}

export interface Debt {
  id: string;
  business_id: string;
  direction: DebtDirection;
  party_type: "customer" | "supplier";
  party_id: string | null;
  party_name: string;
  party_phone: string | null;
  source: "sale" | "purchase" | "manual";
  source_id: string | null;
  original_amount: number;
  amount_paid: number;
  incurred_at: string;
  due_date: string | null;
  status: DebtStatus;
  notes: string | null;
  voided_at: string | null;
}

export interface InventoryMovement {
  id: number;
  business_id: string;
  product_id: string;
  kind: "opening" | "sale" | "restock" | "adjustment" | "return" | "void" | "import";
  qty_delta: number;
  unit_cost: number | null;
  reference_type: string | null;
  reference_id: string | null;
  note: string | null;
  created_at: string;
}

export interface Subscription {
  id: string;
  business_id: string;
  plan_code: PlanCode;
  status: "trial" | "active" | "past_due" | "cancelled" | "suspended";
  interval: "monthly" | "yearly";
  amount: number;
  currency: string;
  paystack_customer_code: string | null;
  paystack_subscription_code: string | null;
  current_period_end: string | null;
  trial_ends_at: string | null;
}

/** Shape returned by dashboard_summary() */
export interface DashboardSummary {
  business_id: string;
  from: string;
  to: string;
  currency: string;
  currency_symbol: string;
  role: Role | null;
  sales_total: number;
  cost_of_goods: number | null;
  gross_profit: number | null;
  expenses_total: number | null;
  net_profit: number | null;
  cash_received: number;
  credit_sales_outstanding: number;
  sales_count: number;
  avg_sale: number;
  owed_to_me: number;
  owed_to_me_overdue: number;
  i_owe: number;
  i_owe_overdue: number;
  low_stock_count: number;
  previous: {
    sales_total: number;
    gross_profit: number | null;
    expenses_total: number | null;
    net_profit: number | null;
    cash_received: number;
  };
  previous_from: string;
  previous_to: string;
}

export interface ProfitAndLoss {
  revenue: number;
  tax_collected: number;
  cogs: number;
  gross_profit: number;
  sales_count: number;
  voided_count: number;
  expenses: number;
  net_profit: number;
  expense_breakdown: Array<{ category: string; amount: number; count: number }>;
  by_day: Array<{ date: string; revenue: number; cogs: number; expenses: number; net: number }>;
}

export interface CashFlowReport {
  cash_in: number;
  cash_out: number;
  net_cash: number;
  from_sales: number;
  from_debt_repayments: number;
  on_expenses: number;
  on_stock: number;
  to_suppliers: number;
  by_day: Array<{ date: string; in: number; out: number; net: number }>;
}

export interface BestSeller {
  product_id: string;
  name: string;
  qty: number;
  revenue: number;
  profit: number;
  orders: number;
}
