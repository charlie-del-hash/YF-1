import { AppShell } from "@/components/app-shell/app-shell";
import { requireOnboardedViewer } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireOnboardedViewer();
  return <AppShell viewer={viewer}>{children}</AppShell>;
}
