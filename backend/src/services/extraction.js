import axios from 'axios';
import AIUsage from '../models/AIUsage.js';
import CatalogueProduct from '../models/CatalogueProduct.js';

const MAX_MESSAGE = 5000; 

export const verifiedCatalogue = () =>
  CatalogueProduct.find({ verified: true, active: true })
    .select('company brand productName aliases orderUnit packSize verified active')
    .lean();


export async function runExtraction(message, operation) {
  const start = Date.now();
  const catalogue = await verifiedCatalogue();
  let result;
  try {
    const response = await axios.post(
      `${process.env.AI_SERVICE_URL || 'http://localhost:8000'}/extract`,
      { message: message.slice(0, MAX_MESSAGE), catalogue },
      { timeout: 30000 },
    );
    result = response.data;
  } catch (error) {
    console.error('AI extraction failed:', error.message);
    result = {
      items: [], confidence: 0, needsReview: true, provider: 'unavailable', model: 'none',
      flags: ['AI service unavailable. No product was guessed; retry extraction or identify products manually.'],
    };
  }
  result.extractionLatencyMs = Date.now() - start;
  if (message.length > MAX_MESSAGE) result.flags = [...(result.flags || []), 'Message was truncated for extraction; check the full text.'];
  const available = result.provider !== 'unavailable';
  await AIUsage.create({
    provider: result.provider || 'baseline', model: result.model || 'deterministic-baseline', operation,
    inputTokens: result.inputTokens || 0, outputTokens: result.outputTokens || 0,
    totalTokens: result.totalTokens || 0, estimatedCostUsd: result.estimatedCostUsd || 0,
    latencyMs: result.extractionLatencyMs, success: available,
    errorType: available ? undefined : 'AI_SERVICE_UNAVAILABLE',
  });
  return result;
}
