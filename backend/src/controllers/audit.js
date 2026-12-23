import AuditLog from "../models/AuditLog.js";
export async function listAudit(req, res, next) {
  try {
    const logs = await AuditLog.find()
      .sort({ createdAt: -1 })
      .limit(Math.min(Number(req.query.limit) || 100, 500))
      .lean();
    res.json({ logs });
  } catch (e) {
    next(e);
  }
}
