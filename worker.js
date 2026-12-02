import { buildPushPayload } from "@block65/webcrypto-web-push";

async function sendProactiveMessage(env) {
  try {
    if (!env.KV_BINDING || !env.AI) return;

    const subscriptionText =
      await env.KV_BINDING.get("push_subscription");

    if (!subscriptionText) return;

    const subscription = JSON.parse(subscriptionText);

    const now = Date.now();
    const lastSent = Number(
      await env.KV_BINDING.get("last_proactive_push") || 0
    );

    // অন্তত ৩ ঘণ্টা বিরতি
    if (now - lastSent < 3 * 60 * 60 * 1000) return;

    // বাংলাদেশ সময় সকাল ৯টা থেকে রাত ৯টার মধ্যে
    const hour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Dhaka",
        hour: "2-digit",
        hourCycle: "h23"
      }).format(new Date())
    );

    if (hour < 9 || hour >= 21) return;

    // প্রতিবার পাঠাবে না; সময়টি কিছুটা অনির্দিষ্ট থাকবে

    const result = await env.AI.run(
      "@cf/google/gemma-4-
