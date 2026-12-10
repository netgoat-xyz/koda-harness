import { Suspense } from "react";
import { ChannelView } from "./channel-view";

async function ChannelContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ChannelView id={id} />;
}

export default function ChannelPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          Loading channel…
        </div>
      }
    >
      <ChannelContent params={params} />
    </Suspense>
  );
}
