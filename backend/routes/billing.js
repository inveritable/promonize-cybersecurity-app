import express from "express";
import { revenueCatWebhook } from "../controllers/billingControllers.js";

const router = express.Router();

router.post("/revenuecat/webhook", revenueCatWebhook);

export default router;
