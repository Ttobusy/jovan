import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getSessionId(token: string): string | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const paddedBase64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const claims = JSON.parse(atob(paddedBase64));
    return typeof claims.session_id === "string" ? claims.session_id : null;
  } catch {
    return null;
  }
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashCode(secret: string, sessionId: string, code: string): Promise<string> {
  const value = new TextEncoder().encode(`${secret}:${sessionId}:${code}`);
  return toHex(await crypto.subtle.digest("SHA-256", value));
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function sendEmail(to: string, subject: string, html: string, text: string): Promise<void> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("JOVAN_EMAIL_FROM");
  if (!apiKey || !from) throw new Error("Email delivery is not configured in Supabase Function secrets.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html, text }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Email provider returned ${response.status}: ${detail}`);
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const codeSecret = Deno.env.get("JOVAN_EMAIL_CHALLENGE_SECRET");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !codeSecret) {
    return respond({ error: "Email verification is not configured on the server." }, 503);
  }

  const authorization = request.headers.get("Authorization") || "";
  const accessToken = authorization.replace(/^Bearer\s+/i, "");
  if (!accessToken) return respond({ error: "Sign in with your password first." }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const userResult = await userClient.auth.getUser(accessToken);
  if (userResult.error || !userResult.data.user) return respond({ error: "Your password login session is invalid." }, 401);
  const user = userResult.data.user;
  if (!user.email) return respond({ error: "This account needs a verified email address for login verification." }, 400);
  const sessionId = getSessionId(accessToken);
  if (!sessionId) return respond({ error: "Could not identify this sign-in session. Please log in again." }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let payload: { action?: string; code?: string };
  try {
    payload = await request.json();
  } catch {
    return respond({ error: "Request body must be valid JSON." }, 400);
  }

  if (payload.action === "send") {
    const retainFrom = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const cleanup = await admin.from("jovan_login_email_challenges").delete().lt("created_at", retainFrom);
    if (cleanup.error) return respond({ error: "Could not clean up expired verification requests." }, 500);
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const rateLimit = await admin.from("jovan_login_email_challenges")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", since);
    if (rateLimit.error) return respond({ error: "Could not check verification limits." }, 500);
    if ((rateLimit.count || 0) >= 5) return respond({ error: "Too many codes requested. Try again in an hour." }, 429);

    const random = new Uint32Array(1);
    crypto.getRandomValues(random);
    const code = String(random[0] % 1000000).padStart(6, "0");
    const challenge = await admin.from("jovan_login_email_challenges").insert({
      user_id: user.id,
      session_id: sessionId,
      code_hash: await hashCode(codeSecret, sessionId, code),
      attempts: 0,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    }).select("id").single();
    if (challenge.error) return respond({ error: "Could not create a verification code." }, 500);

    try {
      await sendEmail(
        user.email,
        "Your JOVAN sign-in verification code",
        `<p>Use this code to finish signing in to JOVAN:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>This code expires in 10 minutes. If you did not try to sign in, you can ignore this email.</p>`,
        `Your JOVAN sign-in code is ${code}. It expires in 10 minutes. If you did not try to sign in, ignore this email.`,
      );
    } catch (error) {
      const deleteResult = await admin.from("jovan_login_email_challenges").delete().eq("id", challenge.data.id);
      if (deleteResult.error) console.error("Could not remove unsent JOVAN sign-in code:", deleteResult.error);
      console.error("Could not send JOVAN sign-in code:", error);
      return respond({ error: "Could not send the verification email. Check the email provider configuration." }, 502);
    }
    return respond({ sent: true });
  }

  if (payload.action === "verify") {
    const code = String(payload.code || "").trim();
    if (!/^\d{6}$/.test(code)) return respond({ error: "Enter the six-digit code from your email." }, 400);
    const challengeResult = await admin.from("jovan_login_email_challenges")
      .select("id,code_hash,attempts,expires_at")
      .eq("user_id", user.id)
      .eq("session_id", sessionId)
      .is("used_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (challengeResult.error) return respond({ error: "Could not check the verification code." }, 500);
    const challenge = challengeResult.data;
    if (!challenge || new Date(challenge.expires_at).getTime() <= Date.now()) {
      return respond({ error: "That code is missing or expired. Request a new one." }, 400);
    }
    if (challenge.attempts >= 5) return respond({ error: "Too many incorrect attempts. Request a new code." }, 429);

    const submittedHash = await hashCode(codeSecret, sessionId, code);
    if (!safeEqual(submittedHash, challenge.code_hash)) {
      const attempts = challenge.attempts + 1;
      const failedAttempt = await admin.from("jovan_login_email_challenges")
        .update({ attempts, used_at: attempts >= 5 ? new Date().toISOString() : null })
        .eq("id", challenge.id);
      if (failedAttempt.error) return respond({ error: "Could not record the verification attempt." }, 500);
      return respond({ error: attempts >= 5 ? "Too many incorrect attempts. Request a new code." : "That code is incorrect." }, 400);
    }

    const verifiedUntil = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    const markUsed = await admin.from("jovan_login_email_challenges")
      .update({ used_at: new Date().toISOString() })
      .eq("id", challenge.id);
    if (markUsed.error) return respond({ error: "Could not complete email verification." }, 500);
    const verifiedSession = await admin.from("jovan_login_verified_sessions").upsert({
      session_id: sessionId,
      user_id: user.id,
      verified_until: verifiedUntil,
    }, { onConflict: "session_id" });
    if (verifiedSession.error) return respond({ error: "Could not activate the verified login session." }, 500);

    let loginAlertSent = true;
    try {
      await sendEmail(
        user.email,
        "New sign-in to your JOVAN account",
        "<p>A new sign-in to your JOVAN account was verified.</p><p>If this was not you, reset your password and review your account security.</p>",
        "A new sign-in to your JOVAN account was verified. If this was not you, reset your password and review your account security.",
      );
    } catch (error) {
      loginAlertSent = false;
      console.error("Could not send JOVAN sign-in alert:", error);
    }
    return respond({ verified: true, loginAlertSent });
  }

  return respond({ error: "Unknown verification action." }, 400);
});
