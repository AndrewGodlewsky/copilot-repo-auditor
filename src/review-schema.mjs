import { CATEGORY_NAMES } from './audit.mjs';
import { RISK_RULES } from './risks.mjs';

const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const string = { type: 'string' };
const integer = { type: 'integer' };
const enumeration = values => ({ type: 'string', enum: values });
const array = (items, extra = {}) => ({ type: 'array', items, ...extra });
const file = object({ path: string, line: integer });
const ci = [object({ runId: integer }), object({ runId: integer, jobIndex: integer }), object({ runId: integer, jobIndex: integer, stepIndex: integer })];

// Provider-enforced shape complements, but never replaces, evidence validation.
export function reviewSchema(scoreIds, checklistIds, riskIds = RISK_RULES.map(r => r.id), { followup = false } = {}) {
  return object({
    summary: string,
    scoreChecks: array(object({ id: scoreIds.length ? enumeration(scoreIds) : string, status: enumeration(['pass', 'partial', 'fail', 'unknown']), reason: string, citations: array({ anyOf: [file, ...ci] }) }), scoreIds.length ? {} : { maxItems: 0 }),
    readinessChecks: array(object({ id: checklistIds.length ? enumeration(checklistIds) : string, status: enumeration(['strong', 'needs-attention', 'unknown', 'not-applicable']), reason: string, action: string, citations: array({ anyOf: [file, ...ci] }) }), checklistIds.length ? {} : { maxItems: 0 }),
    findings: array(object({ category: enumeration(Object.keys(CATEGORY_NAMES)), status: enumeration(['Ready', 'Needs attention', 'Unknown', 'Not applicable']), title: string, detail: string, action: string, citations: array(file) }), followup ? { maxItems: 0 } : { maxItems: 12 }),
    riskChecks: array(object({ id: riskIds.length ? enumeration(riskIds) : string, status: enumeration(['observed', 'not-observed', 'unknown']), reason: string, scope: string, action: string, attribution: enumeration(['supported', 'unclear']), attributionReason: string, affectedChecks: array(string), citations: array(file), corroboration: array({ anyOf: [file, ...ci] }) }), riskIds.length ? {} : { maxItems: 0 }),
  });
}
