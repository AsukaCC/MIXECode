import type {
  ConfirmDialogOptions,
  ContextMenuItem,
  ContextMenuSource,
  LocalApi,
} from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { msg } from "gt-react";

import { isWebUrl } from "./browser/webUrl";
import { requestConfirmDialog } from "./confirmDialog";
import { dismissContextMenu, showContextMenuFallback } from "./contextMenuFallback";
import { readBrowserClientSettings, writeBrowserClientSettings } from "./clientPersistenceStorage";
import { m } from "./i18n/messages";

declare global {
  interface Window {
    readonly __T3_TAURI_LANGUAGE__?: {
      read(): Promise<string | null>;
      write(language: string): Promise<void>;
    };
  }
}

let cachedApi: LocalApi | undefined;

export function createLocalApi(): LocalApi {
  let savedLanguage: string | null = null;
  return {
    dialogs: {
      pickFolder: async (options) => {
        if (!window.desktopBridge) {
          const input = document.createElement("input");
          input.type = "file";
          input.setAttribute("webkitdirectory", "");
          input.setAttribute("directory", "");
          if (options?.initialPath) input.setAttribute("nwdirectory", options.initialPath);
          const files = await new Promise<FileList | null>((resolve) => {
            input.addEventListener("change", () => resolve(input.files), { once: true });
            input.addEventListener("cancel", () => resolve(null), { once: true });
            input.click();
          });
          const first = files?.[0];
          return first?.webkitRelativePath ? first.webkitRelativePath.split("/")[0]! : null;
        }
        return window.desktopBridge.pickFolder(options);
      },
      confirm: async (message, options?: ConfirmDialogOptions) => {
        return requestConfirmDialog(message, options) ?? false;
      },
    },
    shell: {
      openExternal: async (url) => {
        if (window.desktopBridge) {
          const opened = await window.desktopBridge.openExternal(url);
          if (!opened) {
            throw new Error(m(msg("Unable to open link.")));
          }
          return;
        }

        if (!isWebUrl(url)) throw new Error(m(msg("Unable to open link.")));
        window.open(url, "_blank", "noopener,noreferrer");
      },
      openSystemSettings: async (pane) => {
        if (!window.desktopBridge) {
          throw new Error(m(msg("Unable to open System Settings.")));
        }
        const opened = await window.desktopBridge.openSystemSettings(pane);
        if (!opened) {
          throw new Error(m(msg("Unable to open System Settings.")));
        }
      },
    },
    contextMenu: {
      show: async <T extends string>(
        items: readonly ContextMenuItem<T>[],
        position?: { x: number; y: number },
        source?: ContextMenuSource,
      ): Promise<T | null> => {
        if (window.desktopBridge) {
          return window.desktopBridge.showContextMenu(items, position, source) as Promise<T | null>;
        }
        return showContextMenuFallback(items, position, source);
      },
      // Unlike native menus, the DOM fallback needs dismissal when underlying state disappears.
      close: async () => {
        if (!window.desktopBridge) {
          dismissContextMenu();
        }
      },
    },
    persistence: {
      getClientSettings: async () => {
        if (window.desktopBridge) {
          return window.desktopBridge.getClientSettings();
        }
        const settings = readBrowserClientSettings();
        const host = window.__T3_TAURI_LANGUAGE__;
        if (!host) return settings;
        savedLanguage = await host.read();
        if (savedLanguage === null) {
          if (settings) {
            await host.write(settings.language);
            savedLanguage = settings.language;
          }
          return settings;
        }
        return { ...(settings ?? DEFAULT_CLIENT_SETTINGS), language: savedLanguage };
      },
      setClientSettings: async (settings) => {
        if (window.desktopBridge) {
          return window.desktopBridge.setClientSettings(settings);
        }
        const host = window.__T3_TAURI_LANGUAGE__;
        if (host && savedLanguage !== settings.language) {
          await host.write(settings.language);
          savedLanguage = settings.language;
        }
        writeBrowserClientSettings(settings);
      },
    },
  };
}

export function readLocalApi(): LocalApi | undefined {
  if (typeof window === "undefined") return undefined;
  if (cachedApi) return cachedApi;

  cachedApi = createLocalApi();
  return cachedApi;
}

export function ensureLocalApi(): LocalApi {
  const api = readLocalApi();
  if (!api) {
    throw new Error("Local API not found");
  }
  return api;
}
