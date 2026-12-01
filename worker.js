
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
  }
};
          
