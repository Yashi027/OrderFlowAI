import CatalogueProduct from "../models/CatalogueProduct.js";
import { audit } from "../services/audit.js";
export async function listCatalogue(req, res, next) {
  try {
    const products = await CatalogueProduct.find()
      .sort({ company: 1, brand: 1, productName: 1 })
      .lean();
    res.json({ products });
  } catch (e) {
    next(e);
  }
}
export async function addCatalogueProduct(req, res, next) {
  try {
    const {
      sku,
      company,
      brand,
      productName,
      aliases = [],
      orderUnit,
      packSize,
      mrp,
      tradePrice,
      sourceNote,
    } = req.body;
    if (!company || !brand || !productName)
      return res
        .status(400)
        .json({ message: "Company, brand and product name are required" });
    const p = await CatalogueProduct.create({
      sku,
      company,
      brand,
      productName,
      aliases,
      orderUnit,
      packSize,
      mrp,
      tradePrice,
      sourceNote,
      verified: false,
    });
    await audit(req, "catalogue.product.created", "catalogue_product", p._id, {
      verified: false,
    });
    res
      .status(201)
      .json({
        product: p,
        message: "Saved as unverified. An admin must verify source details.",
      });
  } catch (e) {
    next(e);
  }
}
export async function verifyCatalogueProduct(req, res, next) {
  try {
    const p = await CatalogueProduct.findById(req.params.id);
    if (!p) return res.status(404).json({ message: "Product not found" });
    if (!p.sourceNote?.trim())
      return res
        .status(400)
        .json({
          message: "Add a source/verification note before verification",
        });
    p.verified = true;
    p.verifiedBy = req.user._id;
    p.verifiedAt = new Date();
    await p.save();
    await audit(req, "catalogue.product.verified", "catalogue_product", p._id, {
      sourceNote: p.sourceNote,
    });
    res.json({ product: p });
  } catch (e) {
    next(e);
  }
}
