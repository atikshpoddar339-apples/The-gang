import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://atikshpoddar339-apples.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Sign in first." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return json({ error: "Push storage is not configured." }, 503);

    const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your session is invalid. Please log in again." }, 401);

    const { data: member, error: memberError } = await admin.from("members")
      .select("id").eq("auth_user_id", authData.user.id).maybeSingle();
    if (memberError) throw memberError;
    if (!member) return json({ error: "Your member account was not found." }, 403);

    const body = await req.json();
    const sub = body?.subscription;
    const endpoint = sub?.endpoint;
    const p256dh = sub?.keys?.p256dh;
    const auth = sub?.keys?.auth;
    if (typeof endpoint !== "string" || !endpoint.startsWith("https://") ||
        typeof p256dh !== "string" || typeof auth !== "string") {
      return json({ error: "The browser returned an invalid push subscription." }, 400);
    }

    const { error: saveError } = await admin.from("push_subscriptions").upsert({
      member_id: member.id, endpoint, p256dh, auth
    }, { onConflict: "endpoint" });
    if (saveError) throw saveError;

    return json({ saved: true });
  } catch (error) {
    console.error("save-push-subscription error:", error);
    return json({ error: error instanceof Error ? error.message : "Could not save push subscription." }, 500);
  }
});