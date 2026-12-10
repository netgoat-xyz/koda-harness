import { connection } from "next/server";
import { fetchMarketplaceIndex } from "@/lib/marketplace/server";

export async function GET() {
  await connection();
  try {
    const index = await fetchMarketplaceIndex();
    return Response.json(index, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (cause) {
    return Response.json(
      {
        error:
          cause instanceof Error
            ? cause.message
            : "Could not load the marketplace.",
      },
      { status: 502 },
    );
  }
}
