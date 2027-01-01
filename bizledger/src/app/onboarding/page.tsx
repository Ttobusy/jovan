import { redirect } from "next/navigation";
import { getBusinessContext } from "@/lib/auth";
import { BusinessSetupForm } from "@/components/onboarding/business-setup-form";

export const metadata = { title: "Set up your business" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const context = await getBusinessContext();

  // Someone with a business only lands here on purpose, from "Add another business".
  const adding = (await searchParams).new === "1";
  if (context && !adding) redirect("/dashboard");

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 text-center">
        <h1 className="page-title">{context ? "Add another business" : "Welcome to BizLedger"}</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">
          {context
            ? "It gets its own books, staff and settings. Switch between them from the top bar."
            : "Name your business and choose its type. Joining someone else's business? Give the owner the email you signed up with, then come back here."}
        </p>
      </div>
      <BusinessSetupForm />
    </div>
  );
}
