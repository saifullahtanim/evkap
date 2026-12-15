import { ProjectLogo } from "@/components/project-logo";

export default function Loading() {
  return (
    <main className="route-loading" role="status" aria-live="polite">
      <div className="route-loading-brand">
        <ProjectLogo className="brand-logo-loading" priority />
      </div>
      <span className="route-loading-copy">Opening your workspace…</span>
      <span className="route-loading-indicator" aria-hidden="true"><span /></span>
    </main>
  );
}
