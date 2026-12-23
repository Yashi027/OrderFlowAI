import crypto from "node:crypto";
export function verifyWhatsAppSignature(req, res, next) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret)
    return res
      .status(503)
      .json({
        message: "WhatsApp webhook signature verification is not configured",
      });
  const signature = req.get("x-hub-signature-256") || "";
  const expected =
    "sha256=" +
    crypto
      .createHmac("sha256", secret)
      .update(req.rawBody || Buffer.from(""))
      .digest("hex");
  const a = Buffer.from(signature),
    b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b))
    return res.sendStatus(401);
  next();
}
