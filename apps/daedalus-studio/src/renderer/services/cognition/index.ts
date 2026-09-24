// cognition — the agent's mind, in 18 inspectable subsystems.
// 1 contextEngine 2 tokenBudget 3 dedupe 4 contextCache 5 promptCompiler
// 6 agentRouter 7 decisionGateway 8 tokenAccounting 9 memoryHierarchy
// 10 experienceLearning 11 dbClient(SQL protocol) 12 ruleLearning
// 13 decisionTrace 14 confidenceRisk 15 selfElevation 16 modelRouter
// 17 knowledgeGraph 18 skillLibrary — plus selfDiscrepancy (the theory
// that binds self-evaluation to honest behavior).
'use strict';

export * from './dbClient';
export * from './tokenBudget';
export * from './dedupe';
export * from './contextCache';
export * from './promptCompiler';
export * from './agentRouter';
export * from './decisionGateway';
export * from './decisionTrace';
export * from './tokenAccounting';
export * from './memoryHierarchy';
export * from './experienceLearning';
export * from './ruleLearning';
export * from './confidenceRisk';
export * from './selfElevation';
export * from './modelRouter';
export * from './knowledgeGraph';
export * from './skillLibrary';
export * from './contextEngine';
export * from './selfDiscrepancy';
