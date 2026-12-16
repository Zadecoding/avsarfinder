import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "disabled",
    message:
      "Background crawling is disabled. AvsarFinder runs instant on-demand search when users search or update their profile.",
  });
}
