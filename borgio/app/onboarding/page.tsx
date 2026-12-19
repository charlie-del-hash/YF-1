import { Placeholder } from "@/components/placeholder";
import { requireViewer } from "@/lib/auth";

export default async function OnboardingPage() {
  await requireViewer("/onboarding");
  return <Placeholder title="Onboarding" />;
}
