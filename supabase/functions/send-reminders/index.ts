import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const siteUrl = "https://atikshpoddar339-apples.github.io/The-gang/";
const VAPID_PUBLIC_KEY = "BFI1xn3s_BkeVWtuwi_1U8zTUCG7yKRRwOIJ0tvYcxZLODbFa93VhmiZ2r4NaXfCUIzg0GX3ar6rXAAE0TpOUuk";

Deno.serve(async (req) => {
  try {
    const cronSecret = req.headers.get("x-cron-secret") || "";
    const expected = Deno.env.get("CRON_SECRET");
    if (!expected || cronSecret !== expected) return json({ error: "Not authorized." }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (!vapidPrivateKey) return json({ error: "Push notifications are not configured yet." }, 503);
    webpush.setVapidDetails(siteUrl, VAPID_PUBLIC_KEY, vapidPrivateKey);

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

    // "Tomorrow" in Pacific time, so the reminder lines up with when the group actually sees it.
    const now = new Date();
    const pacificDateStr = now.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); // YYYY-MM-DD
    const tomorrow = new Date(pacificDateStr + "T12:00:00Z");
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const tomorrowKey = tomorrow.toISOString().slice(0, 10);

    const { data: hangouts, error: hangoutError } = await admin.from("hangouts")
      .select("id,title,event_date,event_time,location").eq("event_date", tomorrowKey);
    if (hangoutError) throw hangoutError;
    if (!hangouts?.length) return json({ sent: 0, hangouts: 0 });

    const { data: subs, error: subsError } = await admin.from("push_subscriptions")
      .select("id,endpoint,p256dh,auth");
    if (subsError) throw subsError;
    if (!subs?.length) return json({ sent: 0, hangouts: hangouts.length, reason: "No subscriptions." });

    let sent = 0;
    for (const ev of hangouts) {
      const payload = JSON.stringify({
        title: "Tomorrow: " + ev.title,
        body: (ev.event_time ? ev.event_time + " · " : "") + (ev.location || "Location TBD"),
        url: siteUrl
      });
      const results = await Promise.all(subs.map(async (sub) => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
          return true;
        } catch (err) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) await admin.from("push_subscriptions").delete().eq("id", sub.id);
          else console.error("Reminder push error:", err);
          return false;
        }
      }));
      sent += results.filter(Boolean).length;
    }
    return json({ sent, hangouts: hangouts.length });
  } catch (error) {
    console.error("send-reminders error:", error);
    return json({ error: error instanceof Error ? error.message : "Reminder send failed." }, 500);
  }
});
