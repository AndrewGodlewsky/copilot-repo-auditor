import { CATEGORY_NAMES } from './audit.mjs';
import { RISK_RULES } from './risks.mjs';

const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const string = { type: 'string' };
const integer = { type: 'integer' };
const nullableInteger = { type: ['integer', 'null'] };
const enumeration = values => ({ type: 'string', enum: values });
const array = items => ({ type: 'array', items });
const file = object({ path: string, line: integer });
const ci = object({ runId: integer, jobIndex: nullableInteger, stepIndex: nullableInteger });
const mixedCitation = { anyOf: [file, ci] };

// Provider-enforced shape complements, but never replaces, evidence validation.
// Keep within the cross-provider structured-output JSON Schema subset (no maxItems/minItems,
// no optional properties, and compact disjoint anyOf unions) so Anthropic output_config.format.schema,
// OpenAI strict mode, and Gemini all compile the grammar without HTTP 400 rejections.
export function reviewSchema(scoreIds, checklistIds, riskIds = RISK_RULES.map(r => r.id), { followup = false } = {}) {
  const properties = { summary: string };
  if (scoreIds.length) {
    properties.scoreChecks = array(object({ id: enumeration(scoreIds), status: enumeration(['pass', 'partial', 'fail', 'unknown']), reason: string, citations: array(mixedCitation) }));
  }
  if (checklistIds.length) {
    properties.readinessChecks = array(object({ id: enumeration(checklistIds), status: enumeration(['strong', 'needs-attention', 'unknown', 'not-applicable']), reason: string, action: string, citations: array(mixedCitation) }));
  }
  if (!followup) {
    properties.findings = array(object({ category: enumeration(Object.keys(CATEGORY_NAMES)), status: enumeration(['Ready', 'Needs attention', 'Unknown', 'Not applicable']), title: string, detail: string, action: string, citations: array(file) }));
  }
  if (riskIds.length) {
    properties.riskChecks = array(object({ id: enumeration(riskIds), status: enumeration(['observed', 'not-observed', 'unknown']), reason: string, scope: string, action: string, attribution: enumeration(['supported', 'unclear']), attributionReason: string, affectedChecks: array(string), citations: array(file), corroboration: array(mixedCitation) }));
  }
  return object(properties);
}
