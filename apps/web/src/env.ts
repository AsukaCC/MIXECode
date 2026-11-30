export interface TauriAccountHost {
  readClientToken(): Promise<string | null>;
  writeClientToken(token: string | null): Promise<void>;
  getRedirectUrl(locale: string): Promise<string>;
  openOAuth(url: string): Promise<{ callbackUrl: string }>;
}

declare global {
  interface Window {
    readonly __T3_TAURI_ACCOUNT__?: TauriAccountHost;
    readonly __T3_TAURI__?: true;
  }
}

export function getClientPlatform(): "tauri" | "electron" | "web" {
  if (typeof window !== "undefined") {
    if (window.__T3_TAURI__ === true || "__TAURI_INTERNALS__" in window) return "tauri";
    if (window.desktopBridge !== undefined) return "electron";
  }
  return "web";
}

export const clientPlatform = getClientPlatform();
export const isElectron = clientPlatform === "electron";
export const isTauri = clientPlatform === "tauri";
export const isDesktop = clientPlatform !== "web";
