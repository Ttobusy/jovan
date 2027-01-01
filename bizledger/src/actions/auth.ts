"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isStoreId, openLinkedStore } from "@/lib/linked-store";
import { createClient } from "@/lib/supabase/server";

export interface AuthState {
  error?: string;
  message?: string;
}

/** Only allow same-site relative redirects so `next` can never leave the app. */
function safeNext(value: FormDataEntryValue | null): string {
  const raw = String(value ?? "").trim();
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/dashboard";
  return raw;
}

/** Turns Supabase's email-sending errors into something a shop owner can act on. */
function emailProblem(error: { code?: string; message: string }): string {
  if (error.code === "over_email_send_rate_limit") return "We just sent you an email. Wait a few minutes, then try again.";
  if (error.code === "email_address_not_authorized" || /sending .*email/i.test(error.message)) {
    return "We couldn't send the email. Please try again later or contact us.";
  }
  return error.message;
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  if (!email || !password) {
    return { error: "Enter your email and password." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error?.code === "email_not_confirmed") {
    const { error: resendError } = await supabase.auth.resend({ type: "signup", email });
    return resendError
      ? { error: "Confirm your email first. " + emailProblem(resendError) }
      : { message: "Confirm your email first. We have just sent you a new link." };
  }
  if (error) {
    return {
      error:
        error.message === "Invalid login credentials"
          ? "That email and password do not match. Try again or reset your password."
          : error.message,
    };
  }

  revalidatePath("/", "layout");
  const store = next.startsWith("/from-jovan?") ? new URLSearchParams(next.split("?")[1]).get("store") : null;
  redirect(isStoreId(store) ? await openLinkedStore(store) : next);
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("full_name") ?? "").trim();

  if (!fullName) return { error: "Tell us your name." };
  if (!email.includes("@")) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Use at least 8 characters for your password." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("signups not allowed") || msg.includes("signup is disabled")) {
      return {
        error:
          "New accounts are closed at the moment. Please contact us and we will help.",
      };
    }
    return { error: emailProblem(error) };
  }

  // When email confirmation is on there is no session yet.
  if (!data.session) {
    return {
      message: "Check your inbox. We sent you a link to finish signing up. If you can't see it, look in spam.",
    };
  }

  revalidatePath("/", "layout");
  redirect("/onboarding");
}

export async function requestPasswordReset(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "Enter your email address." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/new-password`,
  });

  if (error) return { error: emailProblem(error) };
  return { message: "If that email has an account, a reset link is on its way." };
}

/** Runs when someone presses the button on the page our emails link to. */
export async function confirmEmailLink(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const token_hash = String(formData.get("token_hash") ?? "");
  const type = formData.get("type") === "recovery" ? "recovery" : "email";

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash, type });
  if (error) {
    return {
      error:
        type === "recovery"
          ? "This link has expired or was already used. Ask for a new one below."
          : "This link has expired or was already used. Sign in and we will send a new one if you need it.",
    };
  }

  revalidatePath("/", "layout");
  redirect(type === "recovery" ? "/new-password" : "/onboarding");
}

export async function setNewPassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "Use at least 8 characters for your password." };
  if (password !== String(formData.get("repeat") ?? "")) return { error: "The two passwords do not match." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  redirect("/dashboard");
}
