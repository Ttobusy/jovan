import { pageMeta } from "@/lib/seo";
import { Demo } from "@/components/demo/demo";

export const metadata = pageMeta("Live demo", "Try BizLedger with a sample shop. Name your task bot, give it a job and watch the books change. No account needed.", "/demo");

export default function DemoPage() {
  return <Demo />;
}
