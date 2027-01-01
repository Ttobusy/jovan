import { SignUpForm } from "@/components/auth/auth-forms";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta(
  "Start your free trial",
  "Create your BizLedger account and start your 14-day free trial. No card needed.",
  "/signup",
);

export default function SignupPage() {
  return <SignUpForm />;
}
