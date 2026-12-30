import http from "node:http";
import https from "node:https";

/**
 * An OpenAI-compatible chat endpoint for small helper tasks (keyword ideas).
 * Off unless PARALLAX_LLM_URL is set, e.g. http://localhost:8080/v1/chat/completions
 * for a local llama.cpp server. PARALLAX_LLM_KEY is sent as a bearer token,
 * PARALLAX_LLM_MODEL as the model name, and PARALLAX_LLM_HOST, when set, as the
 * Host header (for a server behind a shared ingress; fetch cannot send it, so
 * node:http is used).
 */
export function llmConfigured(): boolean {
  return Boolean(process.env.PARALLAX_LLM_URL);
}

export async function chat(prompt: string, { maxTokens = 400, temperature = 0.4, timeoutMs = 90_000 } = {}): Promise<string> {
  const target = new URL(process.env.PARALLAX_LLM_URL!);
  const body = JSON.stringify({
    model: process.env.PARALLAX_LLM_MODEL || undefined,
    messages: [{ role: "user", content: prompt }],
    max_tokens: maxTokens,
    temperature,
    // Qwen-style servers: answer directly instead of writing out their reasoning first.
    chat_template_kwargs: { enable_thinking: false },
  });
  const headers: Record<string, string> = { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)) };
  if (process.env.PARALLAX_LLM_KEY) headers.Authorization = `Bearer ${process.env.PARALLAX_LLM_KEY}`;
  if (process.env.PARALLAX_LLM_HOST) headers.Host = process.env.PARALLAX_LLM_HOST;
  const client = target.protocol === "https:" ? https : http;
  const text = await new Promise<string>((resolve, reject) => {
    const req = client.request(target, { method: "POST", headers, timeout: timeoutMs }, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => (res.statusCode && res.statusCode < 300 ? resolve(data) : reject(new Error(`The language model answered ${res.statusCode}`))));
    });
    req.on("timeout", () => req.destroy(new Error("The language model did not answer in time")));
    req.on("error", reject);
    req.end(body);
  });
  const json = JSON.parse(text) as { choices?: { message?: { content?: string } }[] };
  return json.choices?.[0]?.message?.content?.trim() ?? "";
}
