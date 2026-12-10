import { Suspense } from "react";
import { AgentChat } from "./agent-chat";

export default function AgentPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          Loading agent…
        </div>
      }
    >
      <AgentChat />
    </Suspense>
  );
}
