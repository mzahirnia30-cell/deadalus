// wire — re-exports only the cognition pieces the agentLoop needs, under the
// names the loop uses. Keeps the loop's import line stable and readable.
// (This indirection is deliberate: the loop should not know module internals.)
'use strict';
export { dbOp } from './dbClient';
export { newMeter, meterCall, flushRun } from './tokenAccounting';
export { route as routeTurn } from './agentRouter';
export { classifyRisk, requiresHuman } from './decisionGateway';
export { traceRoute, traceDecision } from './decisionTrace';
export { resetWorking, noteFact } from './memoryHierarchy';
export { learnFromFeedback } from './ruleLearning';
export { computeSelfState, selfStateBlock } from './selfDiscrepancy';
export { recordToolUse } from './knowledgeGraph';
export { auditTurn, veritasPromptBlock } from './veritas';
