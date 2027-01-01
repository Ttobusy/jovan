import { NextResponse, type NextRequest } from "next/server";
import { REFERENCE, settlePayment } from "@/lib/paystack";

/** Paystack sends the customer back here. The address proves nothing, so the payment is checked first. */
export async function GET(request: NextRequest) {
  const reference = request.nextUrl.searchParams.get("reference") ?? "";
  const to = new URL("/settings", request.url);
  to.searchParams.set("tab", "billing");
  if (REFERENCE.test(reference)) {
    to.searchParams.set("payment", reference);
    await settlePayment(reference).catch((e) => console.error("billing:", e.message));
  }
  return NextResponse.redirect(to, 303);
}
