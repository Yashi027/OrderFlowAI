import { Router } from "express";
import {
  listOrders,
  extractOrder,
  createOrder,
  changeStatus,
} from "../controllers/orders.js";
import { allowRoles } from "../middleware/auth.js";
const r = Router();
r.get("/", listOrders);
r.post("/extract", extractOrder);
r.post("/", createOrder);
r.patch("/:id/status", changeStatus);
export default r;
