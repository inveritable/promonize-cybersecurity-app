// server.js

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import billingRoute from "./routes/billing.js";
import scanRoute from "./routes/scan.js";
import shieldRoute from "./routes/shield.js";
import v1Route from "./routes/v1.js";
import { requireAuth } from "./middleware/requireAuth.js";
import { checkPostgresHealth } from "./services/postgres.js";

dotenv.config();

const app = express();

app.use(cors());
app.use(express.json());

app.use("/scan", requireAuth, scanRoute);
app.use("/shield", requireAuth, shieldRoute);
app.use("/api/v1", requireAuth, v1Route);
app.use("/billing", billingRoute);

app.get("/", (req, res) => {
  res.send("Promonize backend running");
});

app.get("/health/db", async (req, res) => {
  try {
    const result = await checkPostgresHealth();
    if (!result.ok) {
      return res.status(503).json({ ok: false, reason: result.reason });
    }

    return res.status(200).json({ ok: true, latencyMs: result.latencyMs });
  } catch (error) {
    console.error("DB health check failed:", error);
    return res.status(503).json({ ok: false, reason: "Database unreachable" });
  }
});

app.get("/health/ai", (req, res) => {
  const hasKey = Boolean(process.env.GROQ_API_KEY?.trim());
  if (!hasKey) {
    return res.status(503).json({ ok: false, reason: "GROQ_API_KEY is not set" });
  }
  return res.status(200).json({
    ok: true,
    provider: "groq",
    keyConfigured: true,
    model: process.env.GROQ_MODEL?.trim() || "groq/compound",
  });
});

const port = Number(process.env.PORT) || 3001;
const server = app.listen(port, () => {
  const model = process.env.GROQ_MODEL?.trim() || "groq/compound";
  console.log(`Server running on port ${port} (model=${model})`);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `Port ${port} is already in use. Stop the other process or set PORT in .env (e.g. PORT=3001).`
    );
  } else {
    console.error(err);
  }
  process.exit(1);
});
