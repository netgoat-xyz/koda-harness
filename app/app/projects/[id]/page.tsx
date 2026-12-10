import { Suspense } from "react";
import { ProjectView } from "./project-view";

function ProjectFallback() {
  return (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
      Loading project…
    </div>
  );
}

export default function ProjectPage() {
  return (
    <Suspense fallback={<ProjectFallback />}>
      <ProjectView />
    </Suspense>
  );
}
