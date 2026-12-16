import { NextResponse } from "next/server";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { getSearchProvidersStatus } from "@/lib/search/providers";
import { getGovApiAdaptersStatus } from "@/lib/discovery/gov-apis";
import { getDefaultGeminiModel, isGeminiConfigured } from "@/lib/ai/gemini-client";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "AvsarFinder",
    timestamp: new Date().toISOString(),
    integrations: {
      supabasePublic: isSupabaseConfigured(),
      supabaseAdmin: isSupabaseAdminConfigured(),
      geminiAi: {
        configured: isGeminiConfigured(),
        model: getDefaultGeminiModel(),
      },
      searchProviders: getSearchProvidersStatus(),
      govApis: getGovApiAdaptersStatus(),
    },
  });
}
