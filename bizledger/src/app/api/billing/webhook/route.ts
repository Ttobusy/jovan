import { REFERENCE, settlePayment, signedByPaystack } from "@/lib/paystack";

/** Paystack calls this when money arrives, even if the customer closed the page. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!signedByPaystack(raw, request.headers.get("x-paystack-signature"))) return new Response("bad signature", { status: 401 });
  let reference = "";
  try {
    const event = JSON.parse(raw);
    if (event.event === "charge.success") reference = String(event.data?.reference ?? "");
  } catch {}
  // The same Paystack account can take payments for other things. Those are not ours.
  if (!REFERENCE.test(reference)) return new Response("ok");
  try {
    await settlePayment(reference);
    return new Response("ok");
  } catch (e) {
    console.error("billing:", (e as Error).message);
    return new Response("try again", { status: 500 }); // Paystack sends it again later
  }
}
