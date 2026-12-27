import { verifiedCatalogue } from "./extraction.js";

export class BadRequest extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

const text = (value, max = 200) =>
  String(value ?? "")
    .trim()
    .slice(0, max);

export async function cleanItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 100)
    throw new BadRequest("Provide between 1 and 100 order items");

  const catalogue = await verifiedCatalogue();
  
  return items.map((item) => {
    const productName = text(item?.productName);
    if (!productName) throw new BadRequest("Every item needs a product name");

    const blank =
      item.quantity === null ||
      item.quantity === undefined ||
      item.quantity === "";
    const quantity = blank ? null : Number(item.quantity);

    if (!blank && (!Number.isFinite(quantity) || quantity < 0))
      throw new BadRequest(`Invalid quantity for ${productName}`);
    const matches = catalogue.filter(
      (p) => p.productName.toLowerCase() === productName.toLowerCase(),
    );

    const match =
      matches.find((p) => p.company === item.company) ||
      (matches.length === 1 ? matches[0] : null);
    const confidence = Number(item.confidence);

    return {
      productName: match?.productName || productName,
      company: match?.company || text(item.company) || undefined,
      brand: match?.brand || text(item.brand) || undefined,
      quantity,
      unit: text(item.unit, 40) || match?.orderUnit || "unspecified",
      confidence: confidence >= 0 && confidence <= 1 ? confidence : undefined,
      catalogueMatch: Boolean(match),
    };
  });
}
