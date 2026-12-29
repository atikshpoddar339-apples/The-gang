(() => {
  const button = document.getElementById("test-notification-btn");
  const result = document.getElementById("test-notification-result");
  if (!button || !result) return;

  button.addEventListener("click", async () => {
    button.disabled = true;
    result.textContent = "Sending test…";
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") {
        throw new Error("Allow browser notifications first.");
      }
      const cfg = window.BG_CONFIG || {};
      if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase) {
        throw new Error("Supabase isn't configured.");
      }
      const client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) throw new Error("Log in again, then retry.");
      const registration = await navigator.serviceWorker.getRegistration(new URL("./", document.baseURI).pathname);
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      if (!subscription) throw new Error("This device isn't subscribed yet. Enable notifications first.");

      const { data, error } = await client.functions.invoke("send-push", { body: { kind: "test" } });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if ((data?.sent || 0) > 0) {
        result.textContent = "Sent! Check your notifications.";
      } else if (data?.reason === "No subscriptions for recipients.") {
        result.textContent = "No saved subscription found. Turn notifications off and on, then retry.";
      } else {
        result.textContent = "No notification was delivered. Check the subscription and try again.";
      }
    } catch (error) {
      console.error("Test notification failed:", error);
      result.textContent = error.message || "Couldn't send the test notification.";
    } finally {
      button.disabled = false;
    }
  });
})();