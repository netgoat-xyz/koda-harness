import { SidebarTrigger } from "@/components/ui/sidebar";

export function AppHeader({
  title,
  onToggleSidebar,
}: {
  title: string;
  onToggleSidebar: () => void;
}) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 px-4">
      <SidebarTrigger onClick={onToggleSidebar} />
      <p
        className="view-title min-w-0 truncate text-[15px] font-semibold text-foreground leading-none"
        key={title}
      >
        {title}
      </p>
    </header>
  );
}
