import { readFileSync } from "fs";
import Groq from "groq-sdk";

const raw = readFileSync(".env", "utf8");
const line = raw.split(/\r?\n/).find((l) => l.startsWith("GROQ_API_KEY="));
if (!line) {
  console.log(JSON.stringify({ ok: false, reason: "GROQ_API_KEY line missing" }));
  process.exit(1);
}
const val = line.slice("GROQ_API_KEY=".length);
const key = val.trim().replace(/^["']|["']$/g, "");

console.log(
  JSON.stringify({
    length: key.length,
    startsWithGsk: key.startsWith("gsk_"),
    hadQuotes: /^["']/.test(val) || /["']$/.test(val),
    hadOuterWhitespace: val !== val.trim(),
  }),
);

const g = new Groq({ apiKey: key });
const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
try {
  const r = await g.chat.completions.create({
    model,
    messages: [{ role: "user", content: "Reply with OK only" }],
    max_tokens: 8,
  });
  console.log(
    JSON.stringify({
      ok: true,
      model,
      reply: String(r.choices?.[0]?.message?.content || "").trim().slice(0, 40),
    }),
  );
} catch (e) {
  console.log(
    JSON.stringify({
      ok: false,
      model,
      status: e?.status || null,
      error: String(e?.error?.message || e.message).slice(0, 160),
    }),
  );
}
