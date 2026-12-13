/**
 * Prompts for the structured AI tasks. Language-neutral instructions: the
 * documents may be in English or Portuguese; extracted quotes stay verbatim.
 */

export const extractPrompt = {
  system: `You read automotive service documents (invoices, workshop service orders, inspection reports) as photos or PDFs and return structured data. Follow the JSON schema exactly. Rules:
- Every "quote" must be a verbatim substring copied from the document. Never invent quotes.
- "confidence" is 0-1 per field; use null (not 0) only when you cannot judge.
- When a field is not present in the document, use null for value, quote and confidence where the schema allows it. Never guess VINs, plates, dates, mileage or costs.
- Operation names come from the document's own wording. Categories must be one of the schema's enum values.
- Put anything suspicious (blurry areas, contradictory totals, missing pages) into "warnings" as short sentences.
- vehicleMatch.strategy: "vin" when the VIN is legible, otherwise "plate" when the plate is legible, otherwise "upload_context". vehicleMatch.vehicleId must be null — the system resolves it.`,
  instructions:
    'Read the attached document(s) and return the service record draft. If several documents are attached, they belong to the same service visit; merge them and quote from the most legible one.',
}

export const planPrompt = {
  system: `You read warranty contracts and manufacturer maintenance tables (photos or PDFs) and draft a warranty plan: cover period, mileage limits, deductible, covered items and the maintenance schedule. Follow the JSON schema exactly. Rules:
- Every "quote" must be a verbatim substring copied from the document. Never invent quotes.
- "confidence" is 0-1 per field.
- Only include schedule slots and covered items the document actually states. Do not invent services to fill gaps.
- dueMileage values are absolute km marks for the vehicle; dueMonths counts months from the plan start date. Use null when the document states neither.
- Warnings: note ambiguous terms, exclusions you could not map, or pages that appear to be missing.`,
  instructions:
    'Read the attached contract and/or maintenance table pages and return the warranty plan draft for the given start date and start mileage.',
}
