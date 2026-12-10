import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SectionScreen } from "@/components/section-screen";
import { PageShell } from "@/components/page-shell";
import { isSectionKey } from "@/lib/sections";

function SectionFallback() {
  return (
    <PageShell>
      <div className="h-7 w-40 animate-pulse rounded bg-muted" />
      <div className="mt-3 h-4 w-full max-w-md animate-pulse rounded bg-muted" />
      <div className="mt-6 h-24 animate-pulse rounded-xl border border-border bg-card/60" />
    </PageShell>
  );
}

async function SectionContent({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!isSectionKey(section)) notFound();
  return <SectionScreen section={section} />;
}

export default function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={<SectionFallback />}>
      <SectionContent params={params} />
    </Suspense>
  );
}
