import {
  AppWindow,
  Brain,
  Download,
  Flame,
  Folder,
  ListOrdered,
  Mail,
  Phone,
  Play,
  Search,
} from "lucide-react";
import { createElement } from "react";
import { BRAND_COLORS, BRAND_PATHS } from "@/components/brand-icons";
import { cn } from "@/lib/utils";

const CUSTOM_SLUGS = new Set([
  "microsoft",
  "slack",
  "playwright",
  "mobbin",
  "agentmail",
  "agentphone",
  "browserbase",
  "filesystem",
  "memory",
  "sequential-thinking",
  "fetch",
  "exa",
  "firecrawl",
]);

function MicrosoftMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 23 23"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M1 1h10v10H1z" fill="#F25022" />
      <path d="M12 1h10v10H12z" fill="#7FBA00" />
      <path d="M1 12h10v10H1z" fill="#00A4EF" />
      <path d="M12 12h10v10h-10z" fill="#FFB900" />
    </svg>
  );
}

function SlackMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 127 127"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M27.2 80c0 7.3-5.9 13.2-13.2 13.2C6.7 93.2.8 87.3.8 80c0-7.3 5.9-13.2 13.2-13.2h13.2V80zm6.6 0c0-7.3 5.9-13.2 13.2-13.2 7.3 0 13.2 5.9 13.2 13.2v33c0 7.3-5.9 13.2-13.2 13.2-7.3 0-13.2-5.9-13.2-13.2V80z"
        fill="#E01E5A"
      />
      <path
        d="M47 27c-7.3 0-13.2-5.9-13.2-13.2C33.8 6.5 39.7.6 47 .6c7.3 0 13.2 5.9 13.2 13.2V27H47zm0 6.7c7.3 0 13.2 5.9 13.2 13.2 0 7.3-5.9 13.2-13.2 13.2H13.9C6.6 60.1.7 54.2.7 46.9c0-7.3 5.9-13.2 13.2-13.2H47z"
        fill="#36C5F0"
      />
      <path
        d="M99.9 46.9c0-7.3 5.9-13.2 13.2-13.2 7.3 0 13.2 5.9 13.2 13.2 0 7.3-5.9 13.2-13.2 13.2H99.9V46.9zm-6.6 0c0 7.3-5.9 13.2-13.2 13.2-7.3 0-13.2-5.9-13.2-13.2V13.8C66.9 6.5 72.8.6 80.1.6c7.3 0 13.2 5.9 13.2 13.2v33.1z"
        fill="#2EB67D"
      />
      <path
        d="M80.1 99.8c7.3 0 13.2 5.9 13.2 13.2 0 7.3-5.9 13.2-13.2 13.2-7.3 0-13.2-5.9-13.2-13.2V99.8h13.2zm0-6.6c-7.3 0-13.2-5.9-13.2-13.2 0-7.3 5.9-13.2 13.2-13.2h33.1c7.3 0 13.2 5.9 13.2 13.2 0 7.3-5.9 13.2-13.2 13.2H80.1z"
        fill="#ECB22E"
      />
    </svg>
  );
}

function Monogram({
  letter,
  color,
  className,
}: {
  letter: string;
  color: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid place-items-center font-mono text-[10px] font-bold leading-none tracking-tight",
        className,
      )}
      style={{ color }}
    >
      {letter}
    </span>
  );
}

const LUCIDE_ICONS = {
  agentmail: { icon: Mail, color: "#F97316" },
  agentphone: { icon: Phone, color: "#22C55E" },
  browserbase: { icon: AppWindow, color: "#FF4500" },
  filesystem: { icon: Folder, color: "#F59E0B" },
  memory: { icon: Brain, color: "#A855F7" },
  "sequential-thinking": { icon: ListOrdered, color: "#38BDF8" },
  fetch: { icon: Download, color: "#64748B" },
  exa: { icon: Search, color: "#14B8A6" },
  firecrawl: { icon: Flame, color: "#F97316" },
  playwright: { icon: Play, color: "#2EAD33" },
} as const;

export function hasBrandIcon(slug?: string) {
  return Boolean(slug && (BRAND_PATHS[slug] || CUSTOM_SLUGS.has(slug)));
}

const WHITE_BRANDS = new Set(["vercel", "github", "notion", "elevenlabs"]);

export function BrandIcon({
  slug,
  className,
}: {
  slug?: string;
  className?: string;
}) {
  if (!slug) return null;

  if (slug === "microsoft") return <MicrosoftMark className={className} />;
  if (slug === "slack") return <SlackMark className={className} />;
  if (slug === "mobbin") {
    return <Monogram className={className} color="#FF5A1F" letter="M" />;
  }

  const lucide = LUCIDE_ICONS[slug as keyof typeof LUCIDE_ICONS];
  if (lucide) {
    return createElement(lucide.icon, {
      "aria-hidden": true,
      className,
      style: { color: lucide.color },
    });
  }

  const paths = BRAND_PATHS[slug];
  if (!paths) return null;

  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="currentColor"
      style={{
        color: WHITE_BRANDS.has(slug) ? "currentColor" : BRAND_COLORS[slug],
      }}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      {paths.map((path, index) => (
        <path d={path} key={index} />
      ))}
    </svg>
  );
}
