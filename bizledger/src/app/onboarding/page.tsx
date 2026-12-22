import { redirect } from "next/navigation";
import { getBusinessContext } from "@/lib/auth";
import { BusinessSetupForm } from "@/components/onboarding/business-setup-form";

export const metadata = { title: "Set up your business" };

export default async function OnboardingPage() {
  const context = await getBusinessContext();

  // Someone with an existing business who followed a stale link.
  if (context) redirect("/dashboard");

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent-ink">
          Step 1 of 2
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          Welcome to BizLedger
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">
          Two minutes of setup, then you can record your first sale.
        </p>
      </div>
      <BusinessSetupForm />
    </div>
  );
}
