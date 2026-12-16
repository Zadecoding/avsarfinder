import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "disabled",
    message:
      "Background monitoring/crawling is disabled. Live official results are fetched on-demand via search APIs.",
  });
}
