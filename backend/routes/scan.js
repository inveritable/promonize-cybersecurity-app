import express from "express";
import { checkAssistantQuota } from "../middleware/checkAssistantQuota.js";
import {
  addShieldEvent,
  assistantChat,
  assistantReply,
  checkNumberReputation,
  clearHistory,
  deleteHistoryItem,
  getShieldEvents,
  getShieldStatus,
  getHistory,
  ingestShieldEvents,
  precheckUrl,
  scanCall,
  scanLink,
  scanSms,
  scanText,
} from "../controllers/scanControllers.js";

const router = express.Router();

router.post("/", scanText);
router.post("/text", scanText);
router.post("/link", scanLink);
router.post("/sms", scanSms);
router.post("/call", scanCall);
router.post("/url/precheck", precheckUrl);
router.post("/assistant", checkAssistantQuota, assistantReply);
router.post("/chat", checkAssistantQuota, assistantChat);
router.get("/history", getHistory);
router.delete("/history", clearHistory);
router.delete("/history/:id", deleteHistoryItem);
router.post("/events", ingestShieldEvents);
router.post("/event", addShieldEvent);
router.get("/events", getShieldEvents);
router.get("/status", getShieldStatus);
router.get("/number/reputation", checkNumberReputation);

export default router;
