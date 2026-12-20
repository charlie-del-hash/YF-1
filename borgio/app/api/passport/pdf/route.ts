import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { getDocuments, getPassport } from "@/features/passport/queries";
import { passportSummaryPdf } from "@/lib/pdf/passport-summary";
import { SupabaseEngineStore } from "@/lib/store/supabase";

/** The user's own Passport as a PDF, for them to keep. Logged in the audit trail. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return new NextResponse("Unauthorized", { status: 401 });
  const [fields, documents] = await Promise.all([getPassport(viewer.id), getDocuments()]);
  const bytes = await passportSummaryPdf({
    name: viewer.displayName ?? viewer.email ?? "—",
    fields,
    documents,
    locale: viewer.locale,
    isDemo: viewer.isDemo,
  });
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "passport.pdf_downloaded" });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="pasaporte-borgio.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
