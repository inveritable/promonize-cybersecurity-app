import express from "express";
import { checkAssistantQuota } from "../middleware/checkAssistantQuota.js";
import {
  chatV1,
  clearHistoryV1,
  deleteHistoryV1,
  getHistoryV1,
  reportV1,
  scanLinkV1,
  scanLiveV1,
  scanTextV1,
} from "../controllers/v1Controllers.js";

const router = express.Router();

router.post("/scan/text", scanTextV1);
router.post("/scan/link", scanLinkV1);
router.post("/scan/live", scanLiveV1);
router.post("/chat", checkAssistantQuota, chatV1);

router.get("/history", getHistoryV1);
router.delete("/history/:id", deleteHistoryV1);
router.delete("/history", clearHistoryV1);

router.post("/report", reportV1);

export default router;
