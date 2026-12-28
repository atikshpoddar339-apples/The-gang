import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const allowed = new Set(["siaansh","atiksh","sunny","ryan","mahilan","test"]);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const { member_id, setup_code, password } = await req.json();
    if (!allowed.has(member_id) || typeof setup_code !== "string" || setup_code.length < 8 ||
        typeof password !== "string" || password.length < 8) {
      return json({ error: "Choose a valid member and use a setup code and password of at least 8 characters." }, 400);
    }

    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

    const { data: row, error: lookupError } = await admin.from("members")
      .select("id,claimed_at").eq("id", member_id).maybeSingle();
    if (lookupError) throw lookupError;
    if (!row || row.claimed_at) return json({ error: "That member account has already been claimed." }, 409);

    const { data: claim, error: claimError } = await admin.from("member_claims")
      .select("claim_code_hash").eq("member_id", member_id).maybeSingle();
    if (claimError) throw claimError;
    if (!claim?.claim_code_hash) return json({ error: "This account has not been configured by the site admin yet." }, 409);
    const submittedHash = await sha256(setup_code);
    if (submittedHash !== claim.claim_code_hash) return json({ error: "That setup code is not correct." }, 401);

    const email = member_id + "@members.theboysgang.invalid";
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { member_id }
    });
    if (createError) throw createError;

    // Claim the member atomically. Only one concurrent request can update this row.
    const { data: updated, error: updateError } = await admin.from("members")
      .update({ auth_user_id: created.user.id, claimed_at: new Date().toISOString() })
      .eq("id", member_id).is("claimed_at", null).is("auth_user_id", null)
      .select("id").maybeSingle();

    if (updateError || !updated) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: "That account was just claimed. Please log in instead." }, 409);
    }
    await admin.from("member_claims").delete().eq("member_id", member_id);
    return json({ success: true, member_id });
  } catch (error) {
    console.error("claim-member error:", error);
    return json({ error: error instanceof Error ? error.message : "Account setup failed." }, 500);
  }
});