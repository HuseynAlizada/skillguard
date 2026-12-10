/**
 * Programmatic API.
 *
 *   import { scan } from 'skillguard';
 *   const result = await scan('./skills', { severity: 'medium' });
 */
export { scan } from './scan.js';
export { loadRules, loadRulesFromDir, parseRule, RuleError } from './engine/load-rules.js';
export { scanFile } from './engine/engine.js';
export { riskScore, verdictFor } from './engine/score.js';
export { discover } from './scanner/discover.js';
export { toJson } from './reporters/json.js';
export { toSarif } from './reporters/sarif.js';
export { renderPretty } from './reporters/pretty.js';
export { VERSION } from './version.js';
export * from './types.js';
