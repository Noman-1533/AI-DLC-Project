# client/src/api

Typed API client functions (one file per resource, e.g. `batches.ts`) live here from bolt 008 onwards.
Components never call `fetch` directly, and the HMI never calls `/api/_sim` (only the training panel does).
