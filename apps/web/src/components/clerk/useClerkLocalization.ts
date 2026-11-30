import { zhCN } from "@clerk/localizations";
import { useSyncExternalStore } from "react";

import { getI18nSnapshot, subscribeI18n } from "../../i18n/runtime";

export function useClerkLocalization() {
  const { locale } = useSyncExternalStore(subscribeI18n, getI18nSnapshot);
  return locale === "zh" ? zhCN : undefined;
}
