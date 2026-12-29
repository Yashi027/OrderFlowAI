import { Router } from "express";
import rateLimit from "express-rate-limit";
import { login,me,createUser,listUsers,changePassword,updateUser} from "../controllers/auth.js";
import { authenticate, allowRoles } from "../middleware/auth.js";

const r = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many login attempts. Try again later." },
});

r.post("/login", loginLimiter, login);
r.get("/me", authenticate, me);
r.patch("/password", authenticate, changePassword);
r.get("/users", authenticate, allowRoles("admin"), listUsers);
r.post("/users", authenticate, allowRoles("admin"), createUser);
r.patch('/users/:id', authenticate, allowRoles('admin'), updateUser);

export default r;
