import { ConfirmLinkForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Confirm your email", robots: { index: false }, referrer: "no-referrer" as const };

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string | string[]; type?: string }> }) {
  const { token_hash, type } = await searchParams;
  return <ConfirmLinkForm tokenHash={typeof token_hash === "string" ? token_hash : ""} type={type === "recovery" ? "recovery" : "email"} />;
}
