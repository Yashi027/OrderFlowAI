import crypto from 'node:crypto';
import { google } from 'googleapis';
import Order from '../models/Order.js';
import IntegrationEvent from '../models/IntegrationEvent.js';
import { audit } from '../services/audit.js';
import { runExtraction } from '../services/extraction.js';
import { redact } from '../services/redact.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');

function defaultSheetsClient() {
  const raw = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not configured');
  const creds = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  const auth = new google.auth.JWT({ email: creds.client_email, key: creds.private_key, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
  return google.sheets({ version: 'v4', auth });
}
let createSheetsClient = defaultSheetsClient;
export const setSheetsClientFactory = (factory) => { createSheetsClient = factory || defaultSheetsClient; }; 

const isTransient = (error) => {
  const status = Number(error.response?.status ?? error.status ?? error.code);
  return !Number.isFinite(status) || status === 429 || status >= 500;
};

export async function exportOrderToSheets(req, res, next) {
  try {
    const order = await Order.findById(req.params.id).lean();
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!['approved', 'dispatched'].includes(order.status)) return res.status(409).json({ message: 'Only approved orders can be exported' });
    const spreadsheetId = process.env.GOOGLE_SHEET_ID;
    const range = process.env.GOOGLE_SHEET_RANGE || 'Orders!A:I';
    const tab = range.includes('!') ? range.split('!')[0] : range;
    if (!spreadsheetId) return res.status(503).json({ message: 'GOOGLE_SHEET_ID is not configured' });

    const row = [String(order._id), order.customerId || '', order.customerName || '', order.status,
      new Date(order.createdAt).toISOString(), JSON.stringify(order.items || []), order.sourceType || '',
      order.confidence ?? '', (order.flags || []).join(' | ')];
    const rowHash = sha(JSON.stringify([spreadsheetId, range, row]));

    const key = { provider: 'google_sheets', orderId: String(order._id) };
    let event = await IntegrationEvent.findOne(key);
    if (event?.status === 'success' && event.metadata?.rowHash === rowHash) return res.json({ status: 'already_exported', event });

    let sheets;
    try { sheets = createSheetsClient(); } catch (e) {
      console.error('Google Sheets configuration:', e.message);
      return res.status(503).json({ message: 'Google Sheets credentials are missing or invalid' });
    }
    event ||= await IntegrationEvent.create({ ...key, eventType: 'order_export' });

    let attempt = 0;
    while (attempt < 5) {
      attempt += 1;
      try {
        const read = await sheets.spreadsheets.values.get({ spreadsheetId, range });
        const idx = (read.data.values || []).findIndex((r) => r[0] === String(order._id));
        if (idx >= 0) {
          await sheets.spreadsheets.values.update({ spreadsheetId, range: `${tab}!A${idx + 1}:I${idx + 1}`, valueInputOption: 'RAW', requestBody: { values: [row] } });
        } else {
          await sheets.spreadsheets.values.append({ spreadsheetId, range, valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS', requestBody: { values: [row] } });
        }
        event.set({ status: 'success', attempts: attempt, lastError: '', metadata: { rowHash }, updatedAt: new Date() });
        await event.save();
        await audit(req, 'order.exported.google_sheets', 'order', order._id, { attempts: attempt });
        return res.json({ status: 'exported', attempts: attempt });
      } catch (e) {
        event.set({ status: 'failed', attempts: attempt, lastError: e.message, updatedAt: new Date() });
        await event.save();
        if (!isTransient(e) || attempt === 5) break;
        await sleep(Math.min(1000 * 2 ** (attempt - 1), 10000));
      }
    }
    res.status(502).json({ message: `Google Sheets export failed after ${attempt} attempt(s)`, attempts: attempt });
  } catch (e) { next(e); }
}

export async function whatsappWebhookVerify(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  if (mode === 'subscribe' && token && token === process.env.WHATSAPP_VERIFY_TOKEN) return res.status(200).send(String(req.query['hub.challenge'] ?? ''));
  return res.sendStatus(403);
}

async function ingestMessage(req, msg) {
  const externalId = String(msg.id);
  const senderHash = sha(String(msg.from || '')).slice(0, 16);
  const event = await IntegrationEvent.findOneAndUpdate(
    { provider: 'whatsapp', externalId },
    { $setOnInsert: { eventType: 'inbound_message', status: 'pending', metadata: { senderReferenceHash: senderHash, timestamp: msg.timestamp } } },
    { upsert: true, returnDocument: 'after' });
  if (event.status === 'success') return;

  let order = await Order.findOne({ externalMessageId: externalId });
  if (!order) {
    const safeMessage = redact(msg.text.body);
    const draft = await runExtraction(safeMessage, 'whatsapp_order_extraction');
    try {
      order = await Order.create({
        customerId: `WA-${senderHash}`, customerName: 'WhatsApp retailer (anonymised)',
        sourceMessage: safeMessage.slice(0, 5000), items: draft.items, confidence: draft.confidence,
        extractionLatencyMs: draft.extractionLatencyMs, needsReview: true,
        flags: [...(draft.flags || []), 'Received via WhatsApp Business Platform; verify before approval.'],
        sourceType: 'whatsapp_live', externalMessageId: externalId,
      });
      await audit(req, 'order.received.whatsapp', 'order', order._id, { itemCount: order.items.length });
    } catch (e) {
      if (e.code !== 11000) throw e; 
      order = await Order.findOne({ externalMessageId: externalId });
    }
  }
  event.set({ orderId: String(order._id), status: 'success', updatedAt: new Date() });
  await event.save();
}

export async function whatsappWebhook(req, res, next) {
  try {
    for (const entry of req.body?.entry || []) {
      for (const change of entry.changes || []) {
        for (const msg of change.value?.messages || []) {
          if (msg.type === 'text' && msg.id && msg.text?.body) await ingestMessage(req, msg);
        }
      }
    }
    res.sendStatus(200);
  } catch (e) { next(e); } 
}
