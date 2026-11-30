import { Clerk } from "@clerk/clerk-js";
import {
  InternalClerkProvider,
  buildClerkUIScriptAttributes,
  clerkUIScriptUrl,
} from "@clerk/react/internal";
import { clerkFrontendApiUrlFromPublishableKey } from "@t3tools/shared/relayAuth";
import type { ReactNode } from "react";

import { ManagedRelayAuthProvider } from "../../cloud/managedAuth";
import type { TauriAccountHost } from "../../env";
import { getActiveLocale } from "../../i18n/messages";
import { clerkAppearance } from "./clerkAppearance";
import { useClerkLocalization } from "./useClerkLocalization";

type ClerkUI = NonNullable<Window["__internal_ClerkUICtor"]>;

function loadClerkUI(publishableKey: string): Promise<ClerkUI> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    for (const [key, value] of Object.entries(buildClerkUIScriptAttributes({ publishableKey }))) {
      script.setAttribute(key, value);
    }
    script.onload = () => {
      const ui = window.__internal_ClerkUICtor;
      if (ui) resolve(ui);
      else reject(new Error("Clerk UI did not initialize"));
    };
    script.onerror = () => reject(new Error("Could not load Clerk UI"));
    script.src = clerkUIScriptUrl({ publishableKey });
    document.head.append(script);
  });
}

function createAuth(publishableKey: string, host: TauriAccountHost) {
  const clerk = new Clerk(publishableKey);
  const origin = new URL(clerkFrontendApiUrlFromPublishableKey(publishableKey)).origin;
  clerk.__internal_onBeforeRequest(async (request) => {
    if (request.url?.origin !== origin) throw new Error("Unexpected Clerk request origin");
    request.credentials = "omit";
    request.redirect = "error";
    request.url.searchParams.set("_is_native", "1");
    const token = await host.readClientToken();
    if (token) {
      const headers = new Headers(request.headers);
      headers.set("Authorization", `Bearer ${token}`);
      request.headers = headers;
    }
  });
  clerk.__internal_onAfterResponse(async (_request, response) => {
    if (!response || new URL(response.url).origin !== origin) return;
    const token = response.headers.get("Authorization");
    if (token !== null) await host.writeClientToken(token.replace(/^Bearer\s*/iu, "") || null);
  });
  // The loopback page cannot perform a WebAuthn ceremony for Clerk's relying-party domain.
  clerk.__internal_isWebAuthnSupported = () => false;
  clerk.__internal_isWebAuthnAutofillSupported = async () => false;
  clerk.__internal_isWebAuthnPlatformAuthenticatorSupported = async () => false;
  return {
    Clerk: clerk,
    ui: { ClerkUI: loadClerkUI(publishableKey) },
    __internal_oauthTransport: {
      getRedirectUrl: () => host.getRedirectUrl(getActiveLocale()),
      open: (url: URL) => host.openOAuth(url.href),
    },
  };
}

// Like the host bridge, the build key is fixed for the lifetime of this window.
const host = window.__T3_TAURI_ACCOUNT__;
if (!host) throw new Error("Tauri account integration is unavailable");
const auth = createAuth(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY, host);

export default function TauriManagedAuthShell({
  publishableKey,
  children,
}: {
  readonly publishableKey: string;
  readonly children: ReactNode;
}) {
  const localization = useClerkLocalization();
  return (
    <InternalClerkProvider
      {...auth}
      localization={localization}
      standardBrowser={false}
      appearance={clerkAppearance}
      publishableKey={publishableKey}
    >
      <ManagedRelayAuthProvider>{children}</ManagedRelayAuthProvider>
    </InternalClerkProvider>
  );
}
