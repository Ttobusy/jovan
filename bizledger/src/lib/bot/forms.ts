import "server-only";
import { createDebtAction, payDebtAction, updateDebtDetailsAction } from "@/actions/debts";
import { voidExpenseAction } from "@/actions/expenses";
import { adjustStockAction, createProductAction, restockAction, setProductActiveAction, updateProductAction } from "@/actions/inventory";
import { removeEmployeeAction, saveEmployeeAction } from "@/actions/payroll";
import { voidSaleAction } from "@/actions/sales";
import * as settings from "@/actions/settings";
import type { Args, MoreTool } from "./types";

interface Outcome { error?: string; message?: string }
type Run = (form: FormData, args: Args) => Promise<Outcome | void>;

function toForm(args: Args): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(args)) {
    if (value == null || value === false) { if (value === false) form.set(key, "false"); continue; }
    form.set(key, String(value));
  }
  return form;
}

const LIST_ACTIONS: Record<string, Record<string, Run>> = {
  expense_category: { add: settings.createCategoryAction, rename: settings.renameCategoryAction, turn: settings.toggleCategoryAction },
  product_category: { add: settings.createCategoryAction, rename: settings.renameCategoryAction, turn: settings.toggleCategoryAction },
  unit: { add: settings.createUnitAction, rename: settings.renameUnitAction },
  payment_method: { add: settings.createPaymentMethodAction, rename: settings.renamePaymentMethodAction, turn: settings.togglePaymentMethodAction },
};

/** Each job runs the same server action as its button, with that action's own permission check. */
const RUN: Record<MoreTool, Run> = {
  add_product: (f) => createProductAction({}, f),
  edit_product: (f) => updateProductAction({}, f),
  restock: (f) => restockAction({}, f),
  adjust_stock: (f) => adjustStockAction({}, f),
  archive_product: (f) => setProductActiveAction({}, f),
  void_sale: async (f, a) => {
    const r = await voidSaleAction({}, f);
    return { error: r.error, message: `${a.label} voided. The stock is back and it no longer counts.` };
  },
  void_expense: (f) => voidExpenseAction({}, f),
  add_debt: (f) => createDebtAction({}, f),
  pay_supplier: (f) => payDebtAction({}, f),
  edit_debt: (f) => updateDebtDetailsAction({}, f),
  edit_staff: (f) => saveEmployeeAction({}, f),
  remove_staff: async (f, a) => {
    await removeEmployeeAction(f);
    return { message: `${a.label} is off the payroll.` };
  },
  manage_list: async (f, a) => {
    const actions = LIST_ACTIONS[String(a.list)];
    const run = actions?.[String(a.action).startsWith("turn") ? "turn" : String(a.action)];
    return run ? run(f, a) : { error: "That can't be changed here." };
  },
  edit_business: (f) => settings.updateBusinessAction({}, f),
  toggle_feature: (_f, a) => {
    const form = new FormData();
    const keys = a.keys as string[];
    if (a.area === "card") {
      for (const k of keys) form.append("cards", k);
      return settings.updateDashboardCardsAction({}, form);
    }
    for (const k of keys) form.set(`module_${k}`, "on");
    return settings.updateModulesAction({}, form);
  },
  add_member: (f) => settings.addMemberAction(f),
  change_member_role: (f) => settings.updateMemberRoleAction(f),
  remove_member: (f) => settings.removeMemberAction(f),
};

export async function runForm(tool: MoreTool, args: Args): Promise<string> {
  const run = Object.hasOwn(RUN, tool) ? RUN[tool] : null;
  if (!run) throw new Error("I don't know how to do that one.");
  const out = await run(toForm(args), args);
  if (out?.error) throw new Error(out.error);
  return out?.message ?? "Done.";
}
