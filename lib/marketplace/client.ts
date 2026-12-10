import { apiRequest } from "@/lib/api";
import type {
  MarketplaceIndex,
  MarketplaceInstallRequest,
  MarketplaceInstallResult,
} from "@/lib/marketplace/types";

export function fetchMarketplace() {
  return apiRequest<MarketplaceIndex>("/api/marketplace");
}

export function installMarketplaceItem(input: MarketplaceInstallRequest) {
  return apiRequest<MarketplaceInstallResult>("/api/marketplace/install", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
