import AuditLog from "../models/AuditLog.js";
export async function audit(req, action, entityType, entityId, metadata = {}) {
  try {
    return await AuditLog.create({
      actorId: req.user?._id,
      actorEmail: req.user?.email || "system",
      action,
      entityType,
      entityId: String(entityId || ""),
      metadata,
      requestId: req.id,
      ip: req.ip,
    });
  } catch (e) {
    console.error("Audit write failed", e.message);
    throw e;
  }
}
