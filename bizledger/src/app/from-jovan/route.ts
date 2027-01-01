import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isStoreId, openLinkedStore } from "@/lib/linked-store";

/**
 * The BizLedger button in JOVAN. Opens the business linked to that store, and
 * only that one. Signed-out visitors sign in first (src/proxy.ts).
 */
export async function GET(request: Request) {
  const store = new URL(request.url).searchParams.get("store");
  if (!isStoreId(store)) redirect("/");
  await requireUser();
  redirect(await openLinkedStore(store));
}
