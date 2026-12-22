import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { can, type Capability, type Role } from "@/lib/permissions";
import type { Business, BusinessMember, Profile } from "@/lib/types";

export const BUSINESS_COOKIE = "bl_business";

export interface SessionUser {
  id: string;
  email: string | null;
}

export interface BusinessContext {
  user: SessionUser;
  profile: Profile;
  /** The business currently selected in the switcher. */
  business: Business;
  role: Role;
  /** Every business this user can switch to. */
  memberships: Array<{ business: Business; role: Role }>;
}

async function readUser(): Promise<SessionUser | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  return { id: user.id, email: user.email ?? null };
}

/** Current user or null. Never throws for signed-out visitors. */
export async function getUser(): Promise<SessionUser | null> {
  return readUser();
}

/** Current user or redirect to the sign-in page. */
export async function requireUser(): Promise<SessionUser> {
  const user = await readUser();
  if (!user) redirect("/login");
  return user;
}

async function loadProfile(userId: string): Promise<Profile> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url, phone, is_super_admin")
    .eq("id", userId)
    .single();

  if (error || !data) {
    throw new Error("Your profile could not be loaded. Try signing in again.");
  }
  return data as Profile;
}

async function loadMemberships(userId: string): Promise<Array<{ business: Business; role: Role }>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("business_members")
    .select("role, business:businesses(*)")
    .eq("user_id", userId);

  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Array<{ role: Role; business: Business }>;
  return rows
    .filter((row) => row.business)
    .map((row) => ({ business: row.business, role: row.role }));
}

/**
 * Everything a page needs about "who am I and which business am I in".
 * Picks the business from the switcher cookie, falling back to the first one,
 * and re-validates membership server side on every request.
 */
export async function getBusinessContext(): Promise<BusinessContext | null> {
  const user = await readUser();
  if (!user) return null;

  const profile = await loadProfile(user.id);
  const memberships = await loadMemberships(user.id);

  if (memberships.length === 0) return null;

  const cookieStore = await cookies();
  const wanted = cookieStore.get(BUSINESS_COOKIE)?.value;
  const selected = memberships.find((m) => m.business.id === wanted) ?? memberships[0];

  return {
    user,
    profile,
    business: selected.business,
    role: selected.role,
    memberships,
  };
}

/** Context or redirect to onboarding when the user has no business yet. */
export async function requireBusiness(): Promise<BusinessContext> {
  const user = await requireUser();
  const context = await getBusinessContext();
  if (!context) redirect("/onboarding");
  return { ...context, user: { id: user.id, email: user.email } };
}

/** Throws when the caller's role for this business does not cover `capability`. */
export async function requireCapability(capability: Capability): Promise<BusinessContext> {
  const context = await requireBusiness();
  if (!can(context.role, capability)) {
    throw new Error(
      "You do not have permission to do that. Ask the owner to upgrade your role.",
    );
  }
  return context;
}

export async function isSuperAdmin(): Promise<boolean> {
  const user = await readUser();
  if (!user) return false;
  const profile = await loadProfile(user.id);
  return profile.is_super_admin;
}
