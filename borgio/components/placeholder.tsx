import { Construction } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageContainer } from "@/components/page-header";
import { getI18n } from "@/lib/i18n/server";

export async function Placeholder({ title }: { title: string }) {
  const { m } = await getI18n();
  return (
    <PageContainer>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <Card>
        <CardHeader>
          <Construction aria-hidden className="mb-2 size-6 text-muted-foreground" />
          <CardTitle>{m.placeholder.title}</CardTitle>
          <CardDescription>{m.placeholder.body}</CardDescription>
        </CardHeader>
      </Card>
    </PageContainer>
  );
}
