import type { i18n, TFunction } from 'i18next';
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';

export const I18nContext = createContext<i18n | null>(null);

/**
 * Translation hook: re-renders when the language changes.
 * A few lines instead of `react-i18next`.
 */
export function useT(): TFunction {
  const instance = useContext(I18nContext);
  if (!instance) throw new Error('useT() needs an I18nContext provider');
  const subscribe = useCallback(
    (onChange: () => void) => {
      instance.on('languageChanged', onChange);
      return () => {
        instance.off('languageChanged', onChange);
      };
    },
    [instance],
  );
  const language = useSyncExternalStore(subscribe, () => instance.language);
  return useMemo(() => instance.getFixedT(language), [instance, language]);
}
