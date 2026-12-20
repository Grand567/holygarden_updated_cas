// Holy Garden EMIS — Authenticated ZhipuAI / GLM Proxy Edge Function
// Keeps GLM_API_KEY strictly server-side (never shipped in Web/APK/EXE client bundles).
//
// Required Supabase Secrets:
//   GLM_API_KEY               (ZhipuAI / BigModel API key — set via `supabase secrets set GLM_API_KEY=...`)
//   SUPABASE_URL              (auto-provided)
//   SUPABASE_SERVICE_ROLE_KEY (auto-provided)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_ENDPOINTS = new Set([
  "https://api.z.ai/api/paas/v4/chat/completions",
  "https://api.z.ai/api/openai/v1/chat/completions",
  "https://open.bigmodel.cn/api/paas/v4/chat/completions",
]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return new Response(JSON.stringify({ error: "Missing authorization token." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userData, error: userErr } = await adminClient.auth.getUser(token);
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Invalid or expired session." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: profile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", userData.user.id)
      .maybeSingle();

    const role = String(profile?.role || "").toLowerCase();
    if (!["admin", "teacher"].includes(role)) {
      return new Response(JSON.stringify({ error: "Forbidden: Teacher or Admin role required." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const glmApiKey = (Deno.env.get("GLM_API_KEY") || "").trim();
    if (!glmApiKey) {
      return new Response(JSON.stringify({ error: "GLM_API_KEY secret is not configured on the server." }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const rawBody = await req.text();
    if (rawBody.length > 6 * 1024 * 1024) {
      return new Response(JSON.stringify({ error: "Payload too large (max 6 MB)." }), {
        status: 413,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const body = rawBody ? JSON.parse(rawBody) : {};
    const defaultEndpoint = (Deno.env.get("GLM_ENDPOINT") || "https://api.z.ai/api/paas/v4/chat/completions").trim();
    const explicitEndpoint = ALLOWED_ENDPOINTS.has(body?.endpoint) ? body.endpoint : null;
    const primaryEndpoint = explicitEndpoint || (ALLOWED_ENDPOINTS.has(defaultEndpoint) ? defaultEndpoint : "https://api.z.ai/api/paas/v4/chat/completions");

    const modelName = String(body?.model || "glm-4-flash");
    const isVisionModel = /4v|vision|vl/i.test(modelName);
    const upstreamPayload: Record<string, unknown> = {
      model: modelName,
      messages: Array.isArray(body?.messages) ? body.messages : [],
    };
    if (typeof body?.temperature === "number") upstreamPayload.temperature = body.temperature;
    if (typeof body?.max_tokens === "number") upstreamPayload.max_tokens = Math.min(Math.max(1, body.max_tokens), 8192);
    if (body?.response_format && !isVisionModel) upstreamPayload.response_format = body.response_format;

    const doUpstream = async (url: string) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 45000);
      try {
        return await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${glmApiKey}`,
          },
          body: JSON.stringify(upstreamPayload),
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    let upstreamRes = await doUpstream(primaryEndpoint);

    // If no explicit endpoint was passed and z.ai rejects auth/model, retry bigmodel.cn transparently
    if (
      !explicitEndpoint &&
      [400, 401, 403, 404].includes(upstreamRes.status) &&
      primaryEndpoint.includes("api.z.ai")
    ) {
      const retryRes = await doUpstream("https://open.bigmodel.cn/api/paas/v4/chat/completions");
      if (retryRes.ok || retryRes.status !== 401) {
        upstreamRes = retryRes;
      }
    }

    const contentType = upstreamRes.headers.get("Content-Type") || "application/json";
    const text = await upstreamRes.text();
    return new Response(text, {
      status: upstreamRes.status,
      headers: { ...corsHeaders, "Content-Type": contentType },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String((err as Error)?.message || err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
