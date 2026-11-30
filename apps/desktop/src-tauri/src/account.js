(() => {
  if (window !== window.top || location.origin !== "__ORIGIN__") return;
  // Only application entry points receive the bridge. Client-side routes retain it.
  if (!/^\/(?:$|welcome\/?$|settings(?:\/|$)|threads\/|draft\/|projects\/|new\/?$)/.test(location.pathname)) return;

  const fetchSession = window.fetch.bind(window);
  const invoke = async (command, args = {}) => {
    const session = await fetchSession("/api/auth/session", {
      credentials: "same-origin",
      redirect: "error",
      cache: "no-store",
    });
    if (!session.ok || (await session.json()).authenticated !== true) {
      throw new Error((args.locale ?? document.documentElement.lang) === "zh"
        ? "请先将桌面应用与本地环境配对，再登录。"
        : "Pair this desktop with its local environment before signing in");
    }
    return window.__TAURI_INTERNALS__.invoke(command, { ...args, key: "__KEY__" });
  };
  let signInLocale;
  Object.defineProperty(window, "__T3_TAURI_ACCOUNT__", {
    value: Object.freeze({
      readClientToken: () => invoke("account_read"),
      writeClientToken: (token) => invoke("account_write", { token }),
      getRedirectUrl: (locale = document.documentElement.lang) => {
        signInLocale = locale;
        return invoke("account_redirect", { locale });
      },
      openOAuth: async (url) => ({
        callbackUrl: await invoke("account_open", { url, locale: signInLocale }),
      }),
    }),
  });
})();
