import CatalogueProduct from "../models/CatalogueProduct.js";
import { audit } from "../services/audit.js";

const FIELDS = [
  "sku",
  "company",
  "brand",
  "productName",
  "aliases",
  "orderUnit",
  "packSize",
  "mrp",
  "tradePrice",
  "sourceNote",
];

function pick(body) {
  const data = Object.fromEntries(
    FIELDS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]),
  );
  for (const k of ["mrp", "tradePrice"]) {
    if (data[k] === "") data[k] = null;
    if (data[k] != null && !(Number(data[k]) >= 0))
      throw Object.assign(new Error("Prices must be zero or more"), {
        status: 400,
      });
  }
  if (data.aliases !== undefined)
    data.aliases = []
      .concat(data.aliases)
      .map((a) => String(a).trim())
      .filter(Boolean);
  return data;
}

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
    const data = pick(req.body);
    if (!data.company || !data.brand || !data.productName)
      return res
        .status(400)
        .json({ message: "Company, brand and product name are required" });
    const product = await CatalogueProduct.create({ ...data, verified: false });
    await audit(
      req,
      "catalogue.product.created",
      "catalogue_product",
      product._id,
      { verified: false },
    );
    res
      .status(201)
      .json({
        product,
        message: "Saved as unverified. An admin must verify source details.",
      });
  } catch (e) {
    next(e);
  }
}

export async function updateCatalogueProduct(req, res, next) {
  try {
    const product = await CatalogueProduct.findById(req.params.id);
    if (!product) return res.status(404).json({ message: "Product not found" });
    const data = pick(req.body);
    product.set(data);
    // Any change to the product details needs a fresh check against the source.
    const detailsChanged = FIELDS.some((k) => product.isModified(k));
    if (detailsChanged)
      product.set({
        verified: false,
        verifiedBy: undefined,
        verifiedAt: undefined,
      });
    if (typeof req.body.active === "boolean") product.active = req.body.active;
    await product.save();
    await audit(
      req,
      "catalogue.product.updated",
      "catalogue_product",
      product._id,
      { changes: data, active: product.active },
    );
    res.json({ product });
  } catch (e) {
    next(e);
  }
}

export async function verifyCatalogueProduct(req, res, next) {
  try {
    const product = await CatalogueProduct.findById(req.params.id);
    if (!product) return res.status(404).json({ message: "Product not found" });
    if (!product.sourceNote?.trim())
      return res
        .status(400)
        .json({
          message: "Add a source/verification note before verification",
        });
    product.set({
      verified: true,
      verifiedBy: req.user._id,
      verifiedAt: new Date(),
    });
    await product.save();
    await audit(
      req,
      "catalogue.product.verified",
      "catalogue_product",
      product._id,
      { sourceNote: product.sourceNote },
    );
    res.json({ product });
  } catch (e) {
    next(e);
  }
}
