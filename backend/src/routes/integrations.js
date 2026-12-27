import { Router } from "express";
import {
  exportOrderToSheets,
  whatsappWebhookVerify,
  whatsappWebhook,
} from "../controllers/integrations.js";
import { authenticate, allowRoles } from "../middleware/auth.js";
import { verifyWhatsAppSignature } from "../middleware/verifyWhatsApp.js";
const r = Router();
r.get("/whatsapp/webhook", whatsappWebhookVerify);
r.post("/whatsapp/webhook", verifyWhatsAppSignature, whatsappWebhook);
r.post(
  "/orders/:id/google-sheets",
  authenticate,
  allowRoles("admin", "reviewer"),
  exportOrderToSheets,
);
export default r;
