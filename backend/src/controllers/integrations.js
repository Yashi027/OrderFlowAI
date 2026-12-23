import axios from "axios";
import { google } from "googleapis";
import Order from "../models/Order.js";
import IntegrationEvent from "../models/IntegrationEvent.js";
import { audit } from "../services/audit.js";
import AIUsage from "../models/AIUsage.js";
import CatalogueProduct from "../models/CatalogueProduct.js";
import crypto from "node:crypto";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function sheetsClient() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not configured");
  const creds = JSON.parse(
    raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"),
  );
  const auth = new google.auth.JWT({
    email: creds.client_email,
    key: creds.private_key,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return google.sheets({ version: "v4", auth });
}
export async function exportOrderToSheets(req, res, next) {
  try {
    const order = await Order.findById(req.params.id).lean();
    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.status !== "approved" && order.status !== "dispatched")
      return res
        .status(409)
        .json({ message: "Only approved orders can be exported" });
    const spreadsheetId = process.env.GOOGLE_SHEET_ID,
      range = process.env.GOOGLE_SHEET_RANGE || "Orders!A:O";
    if (!spreadsheetId)
      return res
        .status(503)
        .json({ message: "GOOGLE_SHEET_ID is not configured" });
    const existing = await IntegrationEvent.findOne({
      provider: "google_sheets",
      orderId: String(order._id),
      status: "success",
    });
    if (existing)
      return res.json({ status: "already_exported", event: existing });
    let event = await IntegrationEvent.findOne({
      provider: "google_sheets",
      orderId: String(order._id),
    });
    if (!event)
      event = await IntegrationEvent.create({
        provider: "google_sheets",
        eventType: "order_export",
        orderId: String(order._id),
      });
    const sheets = sheetsClient();
    const row = [
      String(order._id),
      order.customerId || "",
      order.customerName || "",
      order.status,
      new Date(order.createdAt).toISOString(),
      JSON.stringify(order.items || []),
      order.sourceType || "",
      order.confidence ?? "",
      (order.flags || []).join(" | "),
    ];
    let lastError;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        event.attempts = attempt;
        const read = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range,
        });
        const rows = read.data.values || [];
        const idx = rows.findIndex((r) => r[0] === String(order._id));
        if (idx >= 0) {
          await sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `Orders!A${idx + 1}:I${idx + 1}`,
            valueInputOption: "RAW",
            requestBody: { values: [row] },
          });
        } else {
          await sheets.spreadsheets.values.append({
            spreadsheetId,
            range,
            valueInputOption: "RAW",
            insertDataOption: "INSERT_ROWS",
            requestBody: { values: [row] },
          });
        }
        event.status = "success";
        event.lastError = "";
        event.updatedAt = new Date();
        await event.save();
        await audit(req, "order.exported.google_sheets", "order", order._id, {
          attempts: attempt,
        });
        return res.json({ status: "exported", attempts: attempt });
      } catch (e) {
        lastError = e.message;
        event.lastError = lastError;
        await event.save();
        if (attempt < 5)
          await sleep(Math.min(1000 * 2 ** (attempt - 1), 10000));
      }
    }
    event.status = "failed";
    event.lastError = lastError;
    await event.save();
    res
      .status(502)
      .json({
        message: "Google Sheets export failed after retries",
        attempts: event.attempts,
      });
  } catch (e) {
    next(e);
  }
}
export async function whatsappWebhookVerify(req, res) {
  const mode = req.query["hub.mode"],
    token = req.query["hub.verify_token"],
    challenge = req.query["hub.challenge"];
  if (
    mode === "subscribe" &&
    token &&
    token === process.env.WHATSAPP_VERIFY_TOKEN
  )
    return res.status(200).send(challenge);
  return res.sendStatus(403);
}
export async function whatsappWebhook(req, res, next) {
  try {
    const entries = req.body?.entry || [];
    for (const entry of entries) {
      for (const change of entry.changes || []) {
        for (const msg of change.value?.messages || []) {
          if (msg.type !== "text" || !msg.text?.body) continue;
          const externalId = msg.id;
          const prior = await IntegrationEvent.findOne({
            provider: "whatsapp",
            externalId,
          });
          if (prior?.status === "success") continue;
          const senderHash = crypto
            .createHash("sha256")
            .update(String(msg.from || ""))
            .digest("hex")
            .slice(0, 16);
          const event =
            prior ||
            (await IntegrationEvent.create({
              provider: "whatsapp",
              externalId,
              eventType: "inbound_message",
              status: "pending",
              metadata: {
                senderReferenceHash: senderHash,
                timestamp: msg.timestamp,
              },
            }));
          const safeMessage = msg.text.body
            .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, "[PHONE_REDACTED]")
            .replace(
              /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
              "[EMAIL_REDACTED]",
            );
          const verifiedCatalogue = await CatalogueProduct.find({
            verified: true,
            active: true,
          })
            .select(
              "company brand productName aliases orderUnit packSize verified",
            )
            .lean();
          const response = await axios.post(
            `${process.env.AI_SERVICE_URL || "http://ai-service:8000"}/extract`,
            { message: safeMessage, catalogue: verifiedCatalogue },
            { timeout: 30000 },
          );
          const draft = response.data;
          await AIUsage.create({
            provider: draft.provider || "baseline",
            model: draft.model || "deterministic-baseline",
            operation: "whatsapp_order_extraction",
            inputTokens: draft.inputTokens || 0,
            outputTokens: draft.outputTokens || 0,
            totalTokens: draft.totalTokens || 0,
            estimatedCostUsd: draft.estimatedCostUsd || 0,
            latencyMs: draft.extractionLatencyMs || 0,
            success: true,
          });
          const order = await Order.create({
            customerId: `WA-${senderHash}`,
            customerName: "WhatsApp retailer (anonymised)",
            sourceMessage: safeMessage,
            items: draft.items,
            confidence: draft.confidence,
            needsReview: true,
            flags: [
              ...(draft.flags || []),
              "Received via WhatsApp Business Platform; verify before approval.",
            ],
            sourceType: "whatsapp_live",
            externalMessageId: externalId,
          });
          event.orderId = String(order._id);
          event.status = "success";
          event.updatedAt = new Date();
          await event.save();
        }
      }
    }
    res.sendStatus(200);
  } catch (e) {
    next(e);
  }
}
