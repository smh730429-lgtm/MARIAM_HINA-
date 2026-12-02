
import { buildPushPayload } from "@block65/webcrypto-web-push";

async function sendPush(env, subscription, title, body) {
  const payload = await buildPushPayload(
    {
      data: JSON.stringify({
        title,
        body,
        url: "./"
      }),
      options: { ttl: 60 }
    },
    subscription,
    {
      subject: env.VAPID_SUBJECT,
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY
    }
  );

  const response = await fetch(subscription.endpoint, payload);

  if (response.status === 404 || response.status === 410) {
    await env.KV_BINDING.delete("push_subscription");
    throw new Error("Push subscription expired");
  }

  if (!response.ok) {
    throw new Error("Push service error: " + response.status);
  }
}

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

    if (now - lastSent < 3 * 60 * 60 * 1000) return;

    const hour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Dhaka",
        hour: "2-digit",
        hourCycle: "h23"
      }).format(new Date())
    );

    if (hour < 9 || hour >= 21) return;

    const result = await env.AI.run(
      "@cf/google/gemma-4-26b-a4b-it",
      {
        messages: [{
          role: "system",
          content:
            "Write one short, friendly Bangla check-in notification. Be warm and occasionally funny. Never guilt-trip or pressure the user. Return only the notification text."
        }],
        max_tokens: 90,
        chat_template_kwargs: {
          enable_thinking: false
        }
      }
    );

    const message =
      result?.choices?.[0]?.message?.content ||
      result?.response;

    if (!message) return;

    await sendPush(
      env,
      subscription,
      "Mariam Hina 🌸",
      String(message).trim()
    );

    await env.KV_BINDING.put(
      "last_proactive_push",
      String(now)
    );

  } catch (error) {
    console.error("Proactive push error:", error);
  }
}

async function processReminders(env) {
  try {
    if (!env.KV_BINDING) return;

    const subscriptionText =
      await env.KV_BINDING.get("push_subscription");

    if (!subscriptionText) return;

    const subscription = JSON.parse(subscriptionText);

    const remindersText =
      await env.KV_BINDING.get("smart_reminders");

    if (!remindersText) return;

    let reminders = JSON.parse(remindersText);

    if (!Array.isArray(reminders)) return;

    const now = Date.now();
    const remaining = [];

    for (const reminder of reminders) {
      if (!reminder || !Number.isFinite(reminder.dueAt)) {
        continue;
      }

      if (reminder.dueAt > now) {
        remaining.push(reminder);
        continue;
      }

      try {
        await sendPush(
          env,
          subscription,
          "Mariam Hina 🌸",
          reminder.message
        );
      } catch (error) {
        console.error("Reminder delivery error:", error);
        remaining.push(reminder);
      }
    }

    await env.KV_BINDING.put(
      "smart_reminders",
      JSON.stringify(remaining)
    );

  } catch (error) {
    console.error("Reminder processing error:", error);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/subscribe") {
      if (request.method !== "POST") {
        return Response.json(
          { error: "POST required" },
          { status: 405 }
        );
      }

      try {
        if (!env.KV_BINDING) {
          throw new Error("KV binding is missing");
        }

        const body = await request.json();
        const sub = body.subscription;

        if (
          !sub ||
          typeof sub.endpoint !== "string" ||
          !sub.endpoint.startsWith("https://") ||
          !sub.keys?.p256dh ||
          !sub.keys?.auth
        ) {
          return Response.json(
            { error: "Invalid subscription" },
            { status: 400 }
          );
        }

        await env.KV_BINDING.put(
          "push_subscription",
          JSON.stringify(sub)
        );

        return Response.json({ success: true });

      } catch (error) {
        return Response.json(
          { error: String(error.message || "Subscription failed") },
          { status: 500 }
        );
      }
    }

    if (url.pathname === "/api/reminder") {
      if (request.method !== "POST") {
        return Response.json(
          { error: "POST required" },
          { status: 405 }
        );
      }

      if (request.headers.get("Origin") !== url.origin) {
        return Response.json(
          { error: "Invalid origin" },
          { status: 403 }
        );
      }

      try {
        if (!env.KV_BINDING) {
          throw new Error("KV binding is missing");
        }

        const body = await request.json();
        const minutes = Number(body.minutes);
        const message = String(
          body.message || "তোমার রিমাইন্ডারের সময় হয়েছে! 🌸"
        ).trim();

        if (
          !Number.isInteger(minutes) ||
          minutes < 1 ||
          minutes > 43200
        ) {
          return Response.json(
            { error: "Minutes must be between 1 and 43200" },
            { status: 400 }
          );
        }

        if (!message || message.length > 200) {
          return Response.json(
            { error: "Message must be 1–200 characters" },
            { status: 400 }
          );
        }

        const remindersText =
          await env.KV_BINDING.get("smart_reminders");

        const reminders = remindersText
          ? JSON.parse(remindersText)
          : [];

        if (!Array.isArray(reminders) || reminders.length >= 50) {
          return Response.json(
            { error: "Reminder limit reached" },
            { status: 400 }
          );
        }

        const reminder = {
          id: crypto.randomUUID(),
          dueAt: Date.now() + minutes * 60 * 1000,
          message
        };

        reminders.push(reminder);

        await env.KV_BINDING.put(
          "smart_reminders",
          JSON.stringify(reminders)
        );

        return Response.json({
          success: true,
          reminder
        });

      } catch (error) {
        return Response.json(
          { error: String(error.message || "Reminder creation failed") },
          { status: 500 }
        );
      }
    }

    if (url.pathname === "/api/chat") {
      if (request.method !== "POST") {
        return Response.json(
          { error: "POST required" },
          { status: 405 }
        );
      }

      try {
        if (!env.AI) {
          throw new Error("AI binding is missing");
        }

        const body = await request.json();

        if (!Array.isArray(body.messages)) {
          return Response.json(
            { error: "Messages are required" },
            { status: 400 }
          );
        }

        const messages = body.messages
          .filter(m =>
            ["user", "assistant"].includes(m.role) &&
            typeof m.content === "string"
          )
          .slice(-12);

        if (messages.length === 0) {
          return Response.json(
            { error: "No valid messages" },
            { status: 400 }
          );
        }

        const result = await env.AI.run(
          "@cf/google/gemma-4-26b-a4b-it",
          {
            messages: [
              {
                role: "system",
                content:
                  "You are Mariam Hina, a friendly, caring, funny and intelligent AI assistant. Speak naturally in Bangla, Banglish or English according to the user's language. Be respectful, supportive and helpful. Never claim to be a real human."
              },
              ...messages
            ],
            chat_template_kwargs: {
              enable_thinking: false
            },
            max_tokens: 700
          }
        );

        const reply =
          result?.choices?.[0]?.message?.content ||
          result?.response;

        if (!reply) {
          throw new Error("Empty AI response");
        }

        return Response.json({ reply });

      } catch (error) {
        return Response.json(
          {
            error: String(error.message || "AI request failed")
          },
          { status: 500 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, ctx) {
    if (controller.cron === "* * * * *") {
      ctx.waitUntil(processReminders(env));
    }

    if (controller.cron === "0 * * * *") {
      ctx.waitUntil(sendProactiveMessage(env));
    }
  }
};
    
