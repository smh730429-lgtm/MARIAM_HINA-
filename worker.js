
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/chat") {
      if (request.method !== "POST") {
        return Response.json(
          { error: "POST required" },
          { status: 405 }
        );
      }

      try {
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

        const result = await env.AI.run(
          "@cf/meta/llama-3.1-8b-instruct",
          {
            messages: [
              {
                role: "system",
                content:
                  "You are Mariam Hina, a friendly, caring, funny, intelligent AI assistant. Speak naturally in Bangla, Banglish, or English according to the user's language. Be respectful, supportive, and helpful. Never claim to be a real human."
              },
              ...messages
            ],
            max_tokens: 700
          }
        );

        return Response.json({
          reply: result.response || "একটু সমস্যা হয়েছে। আবার চেষ্টা করো।"
        });

      } catch (error) {
        return Response.json(
          { error: "AI request failed. Please try again." },
          { status: 500 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  }
};
          
