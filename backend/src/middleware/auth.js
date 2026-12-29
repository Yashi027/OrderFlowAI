import jwt from "jsonwebtoken";
import User from "../models/User.js";
export async function authenticate(req, res, next) {
  if (req.user) return next();
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token)
      return res.status(401).json({ message: "Authentication required" });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub).select(
      "_id name email role active tokenVersion",
    );
    if (!user || !user.active || (payload.ver || 0) !== (user.tokenVersion || 0))
      return res.status(401).json({ message: "Account unavailable or session expired" });
    req.user = user;
    next();
  } catch (e) {
    return res.status(401).json({ message: "Invalid or expired session" });
  }
}
export function allowRoles(...roles) {
  return (req, res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : res.status(403).json({ message: "Insufficient role permissions" });
}
