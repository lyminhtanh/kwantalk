const GIS_SCRIPT = "https://accounts.google.com/gsi/client";
const SCOPE = "openid email https://www.googleapis.com/auth/drive.file";

export class DriveReloginError extends Error {
  constructor() {
    super("Cần đăng nhập lại Google để đồng bộ Drive.");
    this.name = "DriveReloginError";
  }
}

type TokenResponse = { access_token?: string; expires_in?: number; error?: string };
type TokenClient = { requestAccessToken: (options: { prompt: string }) => void };
type GoogleIdentity = {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: TokenResponse) => void;
        error_callback?: (error: unknown) => void;
      }) => TokenClient;
    };
  };
};

declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

let cached: { token: string; expiresAt: number } | null = null;
let cachedEmail = "";
let scriptPromise: Promise<GoogleIdentity> | null = null;

const TOKEN_STORAGE_KEY = "kwankii.driveToken.v1";
const TOKEN_EXPIRY_BUFFER_MS = 60_000;

// The persisted form deliberately carries no email (ADR 0046): the account
// email stays in memory only, so a stored copy never pairs identity with
// the credential. Legacy values that still contain `email` parse fine and
// the field is dropped on the next write.
export type StoredDriveToken = { token: string; expiresAt: number };

export function parseStoredDriveToken(value: string | null): StoredDriveToken | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { token?: unknown; expiresAt?: unknown };
    if (typeof parsed.token !== "string" || !parsed.token) return null;
    return {
      token: parsed.token,
      expiresAt: typeof parsed.expiresAt === "number" ? parsed.expiresAt : 0,
    };
  } catch {
    return null;
  }
}

// A stored token is only reused while it is comfortably inside its Google
// lifetime; past that it is deleted rather than handed to a doomed sync.
export function isStoredTokenUsable(stored: StoredDriveToken | null, now: number = Date.now()): boolean {
  return stored !== null && stored.expiresAt > now + TOKEN_EXPIRY_BUFFER_MS;
}

function readStoredToken(): StoredDriveToken | null {
  try {
    return parseStoredDriveToken(window.localStorage.getItem(TOKEN_STORAGE_KEY));
  } catch {
    return null;
  }
}

function storeToken(): void {
  if (!cached) return;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify({ token: cached.token, expiresAt: cached.expiresAt }));
  } catch {
    // Storage can be unavailable (private mode); the memory cache still works.
  }
}

function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore unavailable storage.
  }
}

export function forgetDriveToken(): void {
  cached = null;
  clearStoredToken();
}

export function googleClientId(): string {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";
}

export function isGoogleDriveConfigured(clientId: string = googleClientId()): boolean {
  return clientId.length > 0;
}

// Intermediary deploy hosts (ADR 0124): only these two host groups cannot run the
// Google OAuth redirect, so they get the local-folder sync instead. A custom
// domain is deliberately NOT classified here — it may be registered as a Drive
// origin, and only the allowlist in isDriveOriginSupported decides that.
export function isIntermediaryDeployHost(hostname: string = window.location.hostname): boolean {
  const host = hostname.toLowerCase();
  return host.endsWith(".pages.dev") || host.endsWith(".github.io");
}

export function isDriveOriginSupported(hostname: string = window.location.hostname): boolean {
  // Both stable addresses while the rename settles (ADR 0027); localhost is for development.
  return hostname === "kwantalk.vercel.app" || hostname === "pimsleur-webapp.vercel.app" || hostname === "localhost" || hostname === "127.0.0.1";
}

function loadGis(): Promise<GoogleIdentity> {
  if (window.google) return Promise.resolve(window.google);
  scriptPromise ??= new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT;
    script.async = true;
    script.onload = () => {
      if (window.google) resolve(window.google);
      else reject(new DriveReloginError());
    };
    script.onerror = () => reject(new DriveReloginError());
    document.head.append(script);
  });
  return scriptPromise;
}

async function requestToken(interactive: boolean): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + TOKEN_EXPIRY_BUFFER_MS) return cached.token;
  const stored = readStoredToken();
  if (stored && isStoredTokenUsable(stored)) {
    cached = { token: stored.token, expiresAt: stored.expiresAt };
    // Rewriting drops any legacy `email` field from the persisted copy
    // while leaving a still-valid session untouched (ADR 0028/0046).
    storeToken();
    return stored.token;
  }
  if (stored) clearStoredToken();
  const clientId = googleClientId();
  if (!clientId) throw new Error("Bản này chưa được cấu hình Google Drive.");
  if (!isDriveOriginSupported()) throw new Error("Đăng nhập Google chỉ chạy trên domain chính của KwanTalk.");
  const google = await loadGis();
  return new Promise<string>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          clearStoredToken();
          reject(new DriveReloginError());
          return;
        }
        cached = { token: response.access_token, expiresAt: Date.now() + Number(response.expires_in || 3600) * 1000 };
        storeToken();
        resolve(response.access_token);
      },
      error_callback: () => {
        clearStoredToken();
        reject(new DriveReloginError());
      },
    });
    client.requestAccessToken({ prompt: interactive ? "consent" : "" });
  });
}

async function fetchEmail(token: string): Promise<string> {
  if (cachedEmail) return cachedEmail;
  try {
    const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return "";
    const value = await response.json() as { email?: unknown };
    if (typeof value.email === "string") {
      // Memory only — never persisted alongside the token (ADR 0046).
      cachedEmail = value.email;
    }
  } catch (error) {
    console.error("Could not read the Google account email", error);
  }
  return cachedEmail;
}

export async function signInWithGoogle(): Promise<{ token: string; email: string }> {
  const token = await requestToken(true);
  return { token, email: await fetchEmail(token) };
}

export async function getDriveToken(): Promise<string> {
  return requestToken(false);
}

export function cachedDriveEmail(): string {
  return cachedEmail;
}

export async function disconnectGoogle(): Promise<void> {
  const token = cached?.token ?? readStoredToken()?.token;
  cached = null;
  cachedEmail = "";
  clearStoredToken();
  scriptPromise = null;
  if (!token) return;
  try {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    });
  } catch (error) {
    console.error("Could not revoke the Google token", error);
  }
}
