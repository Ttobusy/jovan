import { ForgotPasswordForm } from "@/components/auth/auth-forms";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta(
  "Reset your password",
  "Reset your BizLedger password and get back to your records.",
  "/forgot-password",
);

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
