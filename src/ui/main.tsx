import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createI18n } from '../shared/i18n';
import { App } from './App';
import { loadPageFonts } from './fonts';
import { I18nContext } from './i18n';
import { noteNamesStore } from './note-names';
import { APP_NAME } from '../shared/app';
import './styles.css';

document.title = APP_NAME;

async function start(): Promise<void> {
  const [{ language, noteNames }] = await Promise.all([window.api.getSettings(), loadPageFonts()]);
  noteNamesStore.setState({ names: noteNames });
  const i18n = await createI18n(language);
  document.documentElement.lang = language;
  window.api.onSettingsChanged((state) => {
    document.documentElement.lang = state.language;
    void i18n.changeLanguage(state.language);
    noteNamesStore.setState({ names: state.noteNames });
  });

  const root = document.getElementById('root');
  if (!root) throw new Error('Missing #root element');
  createRoot(root).render(
    <StrictMode>
      <I18nContext value={i18n}>
        <App />
      </I18nContext>
    </StrictMode>,
  );
  document.body.dataset['ready'] = 'true';
}

void start();
