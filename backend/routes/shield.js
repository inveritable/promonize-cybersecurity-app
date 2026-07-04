import express from "express";
import { getShieldEvents, getShieldFlags, getShieldStatus, ingestShieldEvents, syncShieldEvents } from "../controllers/scanControllers.js";

const router = express.Router();

router.post("/events", ingestShieldEvents);
router.post("/events/sync", syncShieldEvents);
router.get("/events", getShieldEvents);
router.get("/status", getShieldStatus);
router.get("/flags", getShieldFlags);

export default router;
