// In-process proof that a request was made by this server for a signed-in user (the AI assistant calling the API on their behalf).
// The proof is the Request object itself, kept in a WeakMap, so no header or cookie from outside can ever fake it.

const KEY = Symbol.for("openbio.internalGrant");
type Store = WeakMap<Request, number>;
const g = globalThis as unknown as Record<symbol, Store | undefined>;
const store = (): Store => (g[KEY] ??= new WeakMap<Request, number>());

export function grantInternal(req: Request, userId: number): Request {
  store().set(req, userId);
  return req;
}

export function internalUserId(req: Request): number | null {
  return store().get(req) ?? null;
}
