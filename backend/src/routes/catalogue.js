import { Router } from "express";
import {
  listCatalogue,
  addCatalogueProduct,
  verifyCatalogueProduct,
} from "../controllers/catalogue.js";
import { authenticate, allowRoles } from "../middleware/auth.js";
const r = Router();
r.get("/", authenticate, listCatalogue);
r.post("/", authenticate, allowRoles("admin", "operator"), addCatalogueProduct);
r.patch(
  "/:id/verify",
  authenticate,
  allowRoles("admin"),
  verifyCatalogueProduct,
);
export default r;
