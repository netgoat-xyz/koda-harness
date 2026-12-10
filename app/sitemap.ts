import type { MetadataRoute } from "next";
import { site } from "@/lib/landing-content";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: site.url, changeFrequency: "weekly", priority: 1 },
    { url: `${site.url}/app`, changeFrequency: "weekly", priority: 0.8 },
  ];
}
