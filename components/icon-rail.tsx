// components/icon-rail.tsx
"use client";

import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Bot,
  CodeXml,
  Globe,
  Home,
  PlugIcon,
  ScrollText,
  Settings2,
  Store,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import {
  Tooltip,
  TooltipCreateHandle,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from "./ui/tooltip";

export type RailItem = { icon: LucideIcon; label: string; hint?: string, url?: string };

type RailPayload = { label: string; hint?: string, url?: string };

export const railTop: RailItem[] = [
  { icon: Home, label: "Home", hint: "Chat with AI", url: "/app" },
  { icon: Bot, label: "Agents", hint: "Your personal agents", url: "/app/agents" },
  { icon: Store, label: "Marketplace", hint: "Premade agents & MCPs", url: "/app/marketplace" },
  { icon: PlugIcon, label: "Plugins", hint: "Plugins to increase functionality", url: "/app/plugins" },
];

export const railBottom: RailItem[] = [
  { icon: Settings2, label: "Settings", hint: "Providers & models", url: "/app/settings" },
  { icon: CodeXml, label: "Developers", hint: "API keys & SDKs", url: "/app/developers" },
  { icon: ScrollText, label: "Logs", hint: "Live request logs", url: "/app/logs" },
  { icon: Globe, label: "Status", hint: "System health", url: "/app/status" },
  { icon: BookOpen, label: "Docs", hint: "Guides & reference", url: "/app/docs" },
];

/** Index the rail reports when the avatar is clicked, so the shell can route to account. */
export const ACCOUNT_INDEX = railTop.length + railBottom.length;

/** Keep the rail highlight aligned with the current route. */
export function railIndexForPath(pathname: string) {
  if (
    pathname === "/app/agents" ||
    pathname.startsWith("/app/agents/") ||
    pathname === "/app/channels" ||
    pathname.startsWith("/app/channels/")
  ) {
    const agents = railTop.findIndex((item) => item.label === "Agents");
    if (agents >= 0) return agents;
  }
  const top = railTop.findIndex((item) => item.url === pathname);
  if (top >= 0) return top;
  const bottom = railBottom.findIndex((item) => item.url === pathname);
  if (bottom >= 0) return railTop.length + bottom;
  if (pathname === "/app/account") return ACCOUNT_INDEX;
  return 0;
}

type Handle = ReturnType<typeof TooltipCreateHandle<RailPayload>>;

function RailTip({ label, hint }: RailPayload) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-medium">{label}</span>
      {hint && <span className="text-[11px] opacity-70">{hint}</span>}
    </span>
  );
}

function RailButton({
  item,
  index,
  offset,
  active,
  onSelect,
  handle,
}: {
  item: RailItem;
  index: number;
  offset: number;
  active: number;
  onSelect: (index: number, url?: string) => void;
  handle: Handle;
}) {
  const isActive = active === offset + index;
  return (
    <TooltipTrigger
      handle={handle}
      payload={{ label: item.label, hint: item.hint }}
      render={
        <button
          type="button"
          aria-label={item.label}
          aria-current={isActive ? "page" : undefined}
          onClick={() => onSelect(offset + index, item.url)}
          className={cn(
            "group relative flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/50",
            isActive && "bg-accent text-accent-foreground",
          )}
        />
      }
    >
      <item.icon
        className="size-4 transition-transform duration-150 group-hover:scale-110"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </TooltipTrigger>
  );
}

export function IconRail({
  active,
  onChange,
}: {
  active: number;
  onChange: (index: number) => void;
}) {
  // One shared handle = one popup that glides between triggers instead of
  // unmount/remount per button. Provider delay applies only to the first open;
  // hopping to a sibling while it's live is instant.
  const handle = useMemo(() => TooltipCreateHandle<RailPayload>(), []);
  const [logoFailed, setLogoFailed] = useState(false);
  const router = useRouter();

  function select(index: number, url?: string) {
    onChange(index);
    if (url) router.push(url);
  }

  return (
    <TooltipProvider delay={450} closeDelay={100}>
      <aside className="flex w-13 shrink-0 flex-col items-center border-r border-sidebar-border bg-sidebar py-3">
        <TooltipTrigger
          handle={handle}
          payload={{ label: "NetGoat OSS", hint: "Back to home" }}
          render={
            <button
              type="button"
              aria-label="NetGoat OSS home"
              onClick={() => {
                onChange(0);
                router.push("/app");
              }}
              className="rounded-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/50"
            />
          }
        >
          {logoFailed ? (
            <span className="grid size-8 place-items-center rounded-lg bg-linear-to-br from-info to-chart-4 font-mono text-[11px] font-bold text-primary-foreground">
              NG
            </span>
          ) : (
            <Image
              src="/github.png"
              alt=""
              width={32}
              height={32}
              onError={() => setLogoFailed(true)}
              className="size-8 rounded-lg"
            />
          )}
        </TooltipTrigger>

        <div className="mt-4 flex flex-col gap-1">
          {railTop.map((item, i) => (
            <RailButton
              key={item.label}
              item={item}
              index={i}
              offset={0}
              active={active}
              onSelect={select}
              handle={handle}
            />
          ))}
        </div>

        <div className="flex-1" />

        <div className="flex flex-col items-center gap-1">
          {railBottom.map((item, i) => (
            <RailButton
              key={item.label}
              item={item}
              index={i}
              offset={railTop.length}
              active={active}
              onSelect={select}
              handle={handle}
            />
          ))}

          <TooltipTrigger
            handle={handle}
            payload={{ label: "Account", hint: "duckeydev · Pro workspace" }}
            render={
              <button
                type="button"
                aria-label="Account"
                onClick={() => {
                  onChange(ACCOUNT_INDEX);
                  router.push("/app/account");
                }}
                className="mt-2 rounded-full transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring/50"
              />
            }
          >
            <Avatar className="[--avatar-size:--spacing(8)]">
              <AvatarImage
                src="/avatar.png"
                alt="User avatar"
                loading="lazy"
                keepMounted
              />
              <AvatarFallback>AP</AvatarFallback>
            </Avatar>
          </TooltipTrigger>
        </div>

        {/* Single shared popup: position, size and content animate between triggers. */}
        <Tooltip handle={handle}>
          {({ payload }) => (
            <TooltipPopup side="right" sideOffset={10}>
              {payload ? (
                <RailTip label={payload.label} hint={payload.hint} />
              ) : null}
            </TooltipPopup>
          )}
        </Tooltip>
      </aside>
    </TooltipProvider>
  );
}