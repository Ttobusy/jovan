const allowedOrigins = new Set([
  "https://jovanon.vercel.app",
  ...(Deno.env.get("JOVAN_ALLOWED_ORIGINS") || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
]);

function headersFor(origin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
  };
  if (origin && allowedOrigins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

Deno.serve((request: Request) => {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) {
    return new Response(JSON.stringify({ error: "This site is not allowed to use checkout." }), {
      status: 403,
      headers: headersFor(origin),
    });
  }
  if (request.method === "OPTIONS") return new Response("ok", { headers: headersFor(origin) });
  return new Response(JSON.stringify({
    error: "Direct bank-transfer checkout is retired. Use verified Paystack checkout for JOVAN orders.",
  }), {
    status: 410,
    headers: headersFor(origin),
  });
});
