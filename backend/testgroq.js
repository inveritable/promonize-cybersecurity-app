import Groq from "groq-sdk";
import dotenv from "dotenv";

dotenv.config();

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

async function test() {
  try {
    const res = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: "Say hello" }],
    });

    console.log("SUCCESS:", res.choices[0].message.content);
  } catch (err) {
    console.log("ERROR:", err.message);
  }
}

test();