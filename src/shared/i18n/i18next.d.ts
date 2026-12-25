import 'i18next';
import type en from './en.json';

// Typed keys: `t('panel.missing')` does not compile.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof en };
  }
}
