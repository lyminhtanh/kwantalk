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

export function googleClientId(): string {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";
}

export function isGoogleDriveConfigured(clientId: string = googleClientId()): boolean {
  return clientId.length > 0;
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
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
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
          reject(new DriveReloginError());
          return;
        }
        cached = { token: response.access_token, expiresAt: Date.now() + Number(response.expires_in || 3600) * 1000 };
        resolve(response.access_token);
      },
      error_callback: () => reject(new DriveReloginError()),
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
    if (typeof value.email === "string") cachedEmail = value.email;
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
  const token = cached?.token;
  cached = null;
  cachedEmail = "";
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
