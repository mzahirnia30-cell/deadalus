// Minimal type declaration for sql.js (SQLite compiled to WebAssembly).
//
// The package ships no bundled types and @types/sql.js is not vendored here, so
// this file declares exactly the surface src/main/db.ts uses. If a call to
// sql.js is added that is not covered below, TypeScript will complain — which is
// the point: the driver stays a thin, reviewable dependency.
declare module 'sql.js' {
  export interface QueryExecResult {
    columns: string[];
    values: unknown[][];
  }

  export interface Statement {
    bind(params?: unknown[] | Record<string, unknown>): boolean;
    step(): boolean;
    get(): unknown[];
    getAsObject(): Record<string, unknown>;
    getColumnNames(): string[];
    reset(): void;
    free(): boolean;
  }

  export interface Database {
    run(sql: string, params?: unknown[] | Record<string, unknown>): Database;
    exec(sql: string, params?: unknown[] | Record<string, unknown>): QueryExecResult[];
    prepare(sql: string): Statement;
    export(): Uint8Array;
    close(): void;
    getRowsModified(): number;
  }

  export interface SqlJsStatic {
    Database: new (data?: Uint8Array | null) => Database;
  }

  export interface SqlJsConfig {
    /** Pre-read binary — used so the WASM loads identically in dev and packaged. */
    wasmBinary?: ArrayBuffer | Uint8Array;
    locateFile?: (file: string) => string;
  }

  export default function initSqlJs(config?: SqlJsConfig): Promise<SqlJsStatic>;
}
