import Order from "../models/Order.js";
import axios from "axios";
import AIUsage from "../models/AIUsage.js";
import { audit } from "../services/audit.js";
import CatalogueProduct from "../models/CatalogueProduct.js";
export async function listOrders(req, res, next) {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).limit(200).lean();
    res.json({ orders });
  } catch (e) {
    next(e);
  }
}
export async function extractOrder(req, res, next) {
  const start = Date.now();
  try {
    const message = String(req.body.message || "").trim();
    if (!message)
      return res.status(400).json({ message: "Message is required" });
    let result;
    const verifiedCatalogue = await CatalogueProduct.find({
      verified: true,
      active: true,
    })
      .select("company brand productName aliases orderUnit packSize verified")
      .lean();
    try {
      const r = await axios.post(
        `${process.env.AI_SERVICE_URL || "http://localhost:8000"}/extract`,
        { message, catalogue: verifiedCatalogue },
        { timeout: 30000 },
      );
      result = r.data;
    } catch (e) {
      result = {
        items: [],
        confidence: 0,
        needsReview: true,
        flags: [
          "AI service unavailable. No product was guessed; retry extraction or identify products manually.",
        ],
        provider: "unavailable",
        model: "none",
      };
    }
    result.extractionLatencyMs = Date.now() - start;
    await AIUsage.create({
      provider: result.provider || "baseline",
      model: result.model || "deterministic-baseline",
      operation: "order_extraction",
      inputTokens: result.inputTokens || 0,
      outputTokens: result.outputTokens || 0,
      totalTokens: result.totalTokens || 0,
      estimatedCostUsd: result.estimatedCostUsd || 0,
      latencyMs: result.extractionLatencyMs,
      success: result.provider !== "unavailable",
      errorType:
        result.provider === "unavailable"
          ? "AI_SERVICE_UNAVAILABLE"
          : undefined,
    });
    res.json({ draft: result });
  } catch (e) {
    await AIUsage.create({
      provider: "unknown",
      model: "unknown",
      operation: "order_extraction",
      latencyMs: Date.now() - start,
      success: false,
      errorType: e.name,
    }).catch(() => {});
    next(e);
  }
}
export async function createOrder(req, res, next) {
  try {
    const {
      sourceMessage,
      items,
      confidence = 0,
      needsReview = true,
      flags = [],
    } = req.body;
    if (!sourceMessage || !Array.isArray(items) || !items.length)
      return res
        .status(400)
        .json({ message: "Source message and at least one item are required" });
    const order = await Order.create({
      sourceMessage,
      items,
      confidence,
      needsReview,
      flags,
      status: "pending_review",
      sourceType: "synthetic_demo",
      createdBy: req.user?._id,
    });
    await audit(req, "order.created", "order", order._id, {
      itemCount: items.length,
      sourceType: "synthetic_demo",
    });
    res.status(201).json({ order });
  } catch (e) {
    next(e);
  }
}
export async function changeStatus(req, res, next) {
  try {
    const allowed = ["approved", "dispatched", "cancelled"];
    if (!allowed.includes(req.body.status))
      return res.status(400).json({ message: "Unsupported status" });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found" });
    if (req.body.status === "dispatched" && order.status !== "approved")
      return res
        .status(409)
        .json({ message: "Only approved orders can be dispatched" });
    if (
      req.body.status === "approved" &&
      (!order.items?.length ||
        order.items.some(
          (i) =>
            !Number.isFinite(Number(i.quantity)) || Number(i.quantity) <= 0,
        ))
    )
      return res
        .status(409)
        .json({
          message:
            "Add a valid positive quantity for every order item before approval",
        });
    if (req.body.status === "approved" && order.status !== "pending_review")
      return res
        .status(409)
        .json({ message: "Only orders awaiting review can be approved" });
    if (
      req.body.status === "approved" &&
      !["admin", "reviewer"].includes(req.user?.role)
    )
      return res
        .status(403)
        .json({ message: "Reviewer or admin role required to approve orders" });
    order.status = req.body.status;
    order.updatedAt = new Date();
    await order.save();
    await audit(req, `order.${req.body.status}`, "order", order._id, {
      status: order.status,
    });
    res.json({ order });
  } catch (e) {
    next(e);
  }
}
