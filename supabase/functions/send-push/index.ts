import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://atikshpoddar339-apples.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const memberNames: Record<string, string> = {
  siaansh: "Siaansh", atiksh: "Atiksh", sunny: "Sunny", ryan: "Ryan", mahilan: "Mahilan"
};
const siteUrl = "https://atikshpoddar339-apples.github.io/The-gang/";
const VAPID_PUBLIC_KEY = "BFI1xn3s_BkeVWtuwi_1U8zTUCG7yKRRwOIJ0tvYcxZLODbFa93VhmiZ2r4NaXfCUIzg0GX3ar6rXAAE0TpOUuk";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Sign in first." }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!vapidPrivateKey) return json({ error: "Push notifications are not configured yet." }, 503);
    webpush.setVapidDetails(siteUrl, VAPID_PUBLIC_KEY, vapidPrivateKey);

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your session is invalid. Please log in again." }, 401);

    const { data: actor, error: actorError } = await admin.from("members")
      .select("id,name").eq("auth_user_id", authData.user.id).maybeSingle();
    if (actorError) throw actorError;
    if (!actor) return json({ error: "Your member account was not found." }, 403);

    const body = await req.json();
    const kind = body?.kind;
    const event = body?.hangout;
    if (!["created", "updated", "cancelled", "rsvp", "story", "test"].includes(kind)) {
      return json({ error: "Invalid notification details." }, 400);
    }

    let recipientIds: string[] = [];
    let title = "";
    let message = "";
    if (kind === "test") {
      recipientIds = [actor.id];
      title = "Hangout HQ test";
      message = "Push notifications are working on this device.";
    } else if (kind === "story") {
      const { data: rows, error } = await admin.from("members").select("id");
      if (error) throw error;
      recipientIds = (rows || []).map((r: { id: string }) => r.id).filter((id: string) => id !== actor.id);
      title = "New story";
      message = (memberNames[actor.id] || actor.name) + " just posted a story.";
    } else if (kind === "rsvp") {
      if (!event || event.created_by === actor.id) return json({ sent: 0, skipped: true });
      recipientIds = [event.created_by];
      title = "New RSVP";
      message = (memberNames[actor.id] || actor.name) + " responded " + (body.status || "") + " to " + event.title + ".";
    } else {
      if (!event || event.created_by !== actor.id) return json({ error: "You can only notify about hangouts you created." }, 403);
      const { data: rows, error } = await admin.from("members").select("id");
      if (error) throw error;
      recipientIds = (rows || []).map((r: { id: string }) => r.id).filter((id: string) => id !== actor.id);
      const labels: Record<string, string> = { created: "New hangout", updated: "Hangout updated", cancelled: "Hangout cancelled" };
      title = labels[kind];
      message = (memberNames[actor.id] || actor.name) + (kind === "created" ? " planned " : kind === "updated" ? " updated " : " cancelled ") + event.title + ".";
    }

    if (!recipientIds.length) return json({ sent: 0, skipped: true });

    const { data: subs, error: subsError } = await admin.from("push_subscriptions")
      .select("id,member_id,endpoint,p256dh,auth").in("member_id", recipientIds);
    if (subsError) throw subsError;
    if (!subs?.length) return json({ sent: 0, skipped: true, reason: "No subscriptions for recipients." });

    const payload = JSON.stringify({ title, body: message, url: siteUrl });
    const results = await Promise.all(subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload
        );
        return true;
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        } else {
          console.error("Push send error:", err);
        }
        return false;
      }
    }));
    const sent = results.filter(Boolean).length;
    return json({ sent, failed: results.length - sent, total: subs.length });
  } catch (error) {
    console.error("send-push error:", error);
    return json({ error: error instanceof Error ? error.message : "Push notification failed." }, 500);
  }
});
