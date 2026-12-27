import Order from "../models/Order.js";
import { audit } from "../services/audit.js";
import { runExtraction } from "../services/extraction.js";
import { cleanItems, BadRequest } from "../services/items.js";
import { redact } from "../services/redact.js";

const ANY = ["admin", "reviewer", "operator"];
const SENIOR = ["admin", "reviewer"];
const TRANSITIONS = {
  pending_review: { approved: SENIOR, cancelled: ANY },
  approved: { dispatched: ANY, cancelled: SENIOR },
  dispatched: {},
  cancelled: {},
};
const STALE =
  "This order was changed by someone else. Reload and review it again.";

const isStale = (req, order) =>
  req.body.expectedUpdatedAt &&
  new Date(req.body.expectedUpdatedAt).getTime() !== order.updatedAt.getTime();

export async function listOrders(req, res, next) {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).limit(200).lean();
    res.json({ orders });
  } catch (e) {
    next(e);
  }
}

export async function extractOrder(req, res, next) {
  try {
    const message = String(req.body.message || "").trim();
    if (!message)
      return res.status(400).json({ message: "Message is required" });
    if (message.length > 5000)
      return res
        .status(400)
        .json({ message: "Message must be 5000 characters or fewer" });
    res.json({
      draft: await runExtraction(redact(message), "order_extraction"),
    });
  } catch (e) {
    next(e);
  }
}

export async function createOrder(req, res, next) {
  try {
    const {
      sourceMessage,
      confidence = 0,
      flags = [],
      customerName,
      customerId,
      extractionLatencyMs,
    } = req.body;
    if (!String(sourceMessage || "").trim())
      throw new BadRequest("Source message is required");
    const items = await cleanItems(req.body.items);
    const order = await Order.create({
      sourceMessage: redact(sourceMessage).slice(0, 5000),
      items,
      confidence: Math.min(Math.max(Number(confidence) || 0, 0), 1),
      flags: Array.isArray(flags) ? flags.slice(0, 50).map(String) : [],
      customerName:
        String(customerName || "")
          .trim()
          .slice(0, 120) || undefined,
      customerId:
        String(customerId || "")
          .trim()
          .slice(0, 80) || undefined,
      extractionLatencyMs: Number(extractionLatencyMs) || undefined,
      needsReview: true,
      status: "pending_review",
      sourceType: "manual_intake",
      createdBy: req.user._id,
    });
    await audit(req, "order.created", "order", order._id, {
      itemCount: items.length,
      sourceType: order.sourceType,
    });
    res.status(201).json({ order });
  } catch (e) {
    next(e);
  }
}

export async function updateOrder(req, res, next) {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.status !== "pending_review")
      return res
        .status(409)
        .json({ message: "Only orders awaiting review can be edited" });
    if (isStale(req, order)) return res.status(409).json({ message: STALE });
    const changes = { updatedAt: new Date() };
    if (req.body.items !== undefined)
      changes.items = await cleanItems(req.body.items);
    if (req.body.customerName !== undefined)
      changes.customerName = String(req.body.customerName).trim().slice(0, 120);
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: "pending_review", updatedAt: order.updatedAt },
      changes,
      { returnDocument: "after", runValidators: true },
    );
    if (!updated) return res.status(409).json({ message: STALE });
    await audit(req, "order.updated", "order", order._id, {
      before: order.items.map((i) => ({
        productName: i.productName,
        quantity: i.quantity,
        unit: i.unit,
      })),
      after: updated.items.map((i) => ({
        productName: i.productName,
        quantity: i.quantity,
        unit: i.unit,
      })),
    });
    res.json({ order: updated });
  } catch (e) {
    next(e);
  }
}

export async function changeStatus(req, res, next) {
  try {
    const target = req.body.status;
    if (!["approved", "dispatched", "cancelled"].includes(target))
      return res.status(400).json({ message: "Unsupported status" });
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found" });
    const roles = TRANSITIONS[order.status]?.[target];
    if (!roles)
      return res
        .status(409)
        .json({
          message: `An order that is ${order.status.replace("_", " ")} cannot be marked ${target}`,
        });
    if (!roles.includes(req.user.role))
      return res
        .status(403)
        .json({ message: "Reviewer or admin role required" });
    if (isStale(req, order)) return res.status(409).json({ message: STALE });
    if (
      target === "approved" &&
      (!order.items.length || order.items.some((i) => !(i.quantity > 0)))
    ) {
      return res
        .status(409)
        .json({
          message:
            "Add a valid positive quantity for every order item before approval",
        });
    }
    const now = new Date();
    const changes = { status: target, updatedAt: now };
    if (target === "approved")
      Object.assign(changes, {
        needsReview: false,
        approvedBy: req.user._id,
        approvedAt: now,
      });
    if (target === "dispatched") changes.dispatchedAt = now;
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status, updatedAt: order.updatedAt },
      changes,
      { returnDocument: "after" },
    );
    if (!updated) return res.status(409).json({ message: STALE });
    await audit(req, `order.${target}`, "order", order._id, {
      from: order.status,
    });
    res.json({ order: updated });
  } catch (e) {
    next(e);
  }
}
