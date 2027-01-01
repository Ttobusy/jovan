import { NewPasswordForm } from "@/components/auth/auth-forms";

export const metadata = { title: "Choose a new password", robots: { index: false } };

export default function NewPasswordPage() {
  return <NewPasswordForm />;
}
