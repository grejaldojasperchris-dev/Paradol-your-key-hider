export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = typeof process.env.GROQ_API_KEY === "string"
    ? process.env.GROQ_API_KEY.trim()
    : "";

  if (!apiKey) {
    return res.status(500).json({ error: "GROQ_API_KEY is not configured on Vercel" });
  }

  let body = {};
  try {
    if (typeof req.body === "string") {
      body = req.body.trim() ? JSON.parse(req.body) : {};
    } else if (req.body && typeof req.body === "object") {
      body = req.body;
    }
  } catch {
    return res.status(400).json({ error: "Invalid JSON request body" });
  }

  const { model, messages, max_completion_tokens, reasoning_effort, temperature } = body || {};

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "messages array is required" });
  }

  const hasValidMessage = messages.some(
    (m) => m && typeof m.role === "string" && m.content !== undefined && m.content !== null
  );
  if (!hasValidMessage) {
    return res.status(400).json({ error: "Each message must include role and content" });
  }

  const payload = {
    model: typeof model === "string" && model.trim() ? model.trim() : "openai/gpt-oss-120b",
    messages,
    max_completion_tokens:
      typeof max_completion_tokens === "number" && Number.isFinite(max_completion_tokens)
        ? Math.max(1, Math.min(32768, Math.floor(max_completion_tokens)))
        : 2400,
    reasoning_effort:
      typeof reasoning_effort === "string" && reasoning_effort.trim()
        ? reasoning_effort.trim()
        : "high",
    temperature:
      typeof temperature === "number" && Number.isFinite(temperature)
        ? Math.max(0, Math.min(2, temperature))
        : 0.5,
  };

  try {
    const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    const rawText = await upstream.text();
    res.status(upstream.status).setHeader("Content-Type", "application/json; charset=utf-8");

    try {
      JSON.parse(rawText);
      return res.send(rawText);
    } catch {
      return res.send(
        JSON.stringify({
          error: upstream.ok ? "Invalid JSON from upstream" : "Upstream Groq error",
          status: upstream.status,
          raw: rawText,
        })
      );
    }
  } catch (err) {
    return res.status(502).json({
      error: "Failed to reach Groq API",
      details: err instanceof Error ? err.message : String(err),
    });
  }
}
