# Risk Register

| ID | Risk | Likelihood | Impact | Mitigation | Owner | Status |
|---|---|---|---|---|---|---|
| R-001 | Reconstructed Phase 1 contracts diverge from lost originals | Low | Medium | Recovered tarball adopted; frozen seven validated by fixtures | Platform | Mitigated |
| R-002 | Simulator/real-adapter drift | Medium | High | Adapter-only execution seam (ADR-0012); shared capability registry | Execution | Open |
| R-003 | Confidence scores treated as probabilities | Medium | Medium | Explicit semantics in uncertainty + cognition kernels | Cognition | Mitigated |
| R-004 | No CI on shared remote | High | Medium | Local gate script + GitHub Actions workflow | Platform | Open |
| R-005 | Cognitive kernel coupling | Medium | High | Versioned interfaces only; no cross-kernel imports (ADR-0015) | Cognition | Mitigated |
| R-006 | `object_exists` criterion unimplemented | Low | Low | Unknown kinds fail loudly in validation report | Validation | Accepted debt |
