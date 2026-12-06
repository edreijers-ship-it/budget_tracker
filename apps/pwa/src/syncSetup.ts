import { SheetsApi, googleTokenProvider } from "./google";
import { SyncEngine } from "./sync";

/**
 * The Google OAuth client id comes from the build (VITE_GOOGLE_CLIENT_ID, set on the
 * hosted site) or is pasted in Accounts & data, which is handy for local testing.
 */
const KEY = "bt.googleClientId";
export const builtInClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? "";
export const clientId = (): string => localStorage.getItem(KEY) || builtInClientId;
export const setClientId = (id: string) => { if (id.trim()) localStorage.setItem(KEY, id.trim()); else localStorage.removeItem(KEY); reset(); };

let tokens: ReturnType<typeof googleTokenProvider> | null = null;
let api: SheetsApi | null = null;
let engine: SyncEngine | null = null;

function reset() { engine?.stop(); tokens = null; api = null; engine = null; }

export function sheetsApi(): SheetsApi {
  if (!clientId()) throw new Error("Add a Google client ID first.");
  tokens ??= googleTokenProvider(clientId());
  api ??= new SheetsApi(tokens);
  return api;
}

/** Asks for Google sign-in now (call from a click, so the popup is allowed). */
export async function signIn(): Promise<void> {
  sheetsApi();
  await tokens!({ interactive: true });
}

export function syncEngine(): SyncEngine | null {
  if (!clientId()) return null;
  engine ??= new SyncEngine(sheetsApi());
  return engine;
}

export function signOut() { tokens?.revoke(); reset(); }
