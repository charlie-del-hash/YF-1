import { Placeholder } from "@/components/placeholder";
import { getI18n } from "@/lib/i18n/server";

export default async function Page() {
  const { m } = await getI18n();
  return <Placeholder title={m.legal.disclaimerTitle} />;
}
