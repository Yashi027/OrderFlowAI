import { Router } from "express";
import { listAudit } from "../controllers/audit.js";
import { authenticate, allowRoles } from "../middleware/auth.js";
const r = Router();

r.get("/", authenticate, allowRoles("admin", "reviewer"), listAudit);

export default r;
