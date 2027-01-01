import { Suspense } from "react";
import { SignInForm } from "@/components/auth/auth-forms";
import { Skeleton } from "@/components/ui/states";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta(
  "Sign in",
  "Sign in to BizLedger to record sales, track stock and see your real profit.",
  "/login",
);

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-[26rem] w-full rounded-2xl" />}>
      <LoginForm searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginForm({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  return <SignInForm next={params.next} />;
}
