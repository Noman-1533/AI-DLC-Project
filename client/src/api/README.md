# client/src/api

The typed API client: the only code in the client that calls `fetch` (ESLint `no-restricted-globals` + `src/architecture.test.ts`).

- `http.ts` - the request helper; a non-2xx answer becomes `ApiError` with the server's `{error:{code,message,details}}`, and no answer from WeighingMS becomes `NETWORK_UNREACHABLE`.
- `station.ts` - the station API calls (`/api/station/...`).
- `types.ts` - the response types (mirror the server DTOs; see `/api/docs`).

The HMI never calls `/api/_sim`; only the training panel (bolt 009) will.
