# API Design: <Name>

Every API design must include all sections below.

## Contract

Endpoints/operations, request and response schemas, versioning strategy, error format, idempotency guarantees, backward-compatibility policy.

## Security

- Authentication and authorization model
- Attack surface analysis
- Failure scenarios (token theft, replay, injection, rate abuse)
- Security controls mapped to each threat

## Validation

Input validation rules and where they are enforced (edge, service, database).

## Documentation

Where the contract is published and how it stays in sync with the code.

## Testing strategy

Contract tests, negative tests, security tests, load tests.
