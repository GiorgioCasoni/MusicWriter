import type { MenuItemConstructorOptions } from 'electron';
import type { TFunction } from 'i18next';
import { APP_NAME } from '../shared/app';
import type { MenuCommand, RecentFile } from '../shared/ipc';
import { LANGUAGES, NOTE_NAMES, type Settings, type SettingsPatch } from '../shared/settings';

interface MenuOptions {
  t: TFunction;
  settings: Settings;
  isDevelopment: boolean;
  update: (patch: SettingsPatch) => void;
  /** Sends a command to the page that has the focus. */
  send: (command: MenuCommand) => void;
  /** File › Open recent (DOC-10). */
  recent: RecentFile[];
  openRecent: (path: string) => void;
  clearRecent: () => void;
}

/** Application menu. Only commands that work are listed. */
export function menuTemplate({
  t,
  settings,
  isDevelopment,
  update,
  send,
  recent,
  openRecent,
  clearRecent,
}: MenuOptions): MenuItemConstructorOptions[] {
  const isMac = process.platform === 'darwin';
  const radio = (label: string, checked: boolean, click: () => void): MenuItemConstructorOptions => ({
    label,
    type: 'radio',
    checked,
    click,
  });

  const command = (label: string, name: MenuCommand, accelerator?: string): MenuItemConstructorOptions => ({
    label,
    ...(accelerator ? { accelerator } : {}),
    click: () => {
      send(name);
    },
  });
  /** The shortcut is shown but left to the page. */
  const shown = (label: string, name: MenuCommand, accelerator: string): MenuItemConstructorOptions => ({
    ...command(label, name, accelerator),
    registerAccelerator: false,
  });

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: APP_NAME,
            submenu: [
              command(t('menu.about', { name: APP_NAME }), 'about'),
              { type: 'separator' },
              { role: 'hide', label: t('menu.hide', { name: APP_NAME }) },
              { role: 'hideOthers', label: t('menu.hideOthers') },
              { role: 'unhide', label: t('menu.showAll') },
              { type: 'separator' },
              { role: 'quit', label: t('menu.quit') },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: t('menu.file'),
      submenu: [
        command(t('menu.new'), 'new', 'CmdOrCtrl+N'),
        command(t('menu.newWindow'), 'newWindow', 'CmdOrCtrl+Shift+N'),
        {
          label: t('menu.open'),
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            send('open');
          },
        },
        {
          label: t('menu.openRecent'),
          submenu: [
            ...recent.map((file): MenuItemConstructorOptions => ({
              label: file.name,
              toolTip: file.path,
              click: () => {
                openRecent(file.path);
              },
            })),
            ...(recent.length > 0 ? [{ type: 'separator' } satisfies MenuItemConstructorOptions] : []),
            { label: t('menu.clearRecent'), enabled: recent.length > 0, click: clearRecent },
          ],
        },
        command(t('menu.importGuitarPro'), 'importGuitarPro', 'CmdOrCtrl+Shift+O'),
        command(t('menu.importReport'), 'importReport'),
        { type: 'separator' },
        command(t('menu.save'), 'save', 'CmdOrCtrl+S'),
        command(t('menu.saveAs'), 'saveAs', 'CmdOrCtrl+Shift+S'),
        { type: 'separator' },
        {
          label: t('menu.export'),
          accelerator: 'CmdOrCtrl+E',
          click: () => {
            send('export');
          },
        },
        command(t('menu.print'), 'print', 'CmdOrCtrl+P'),
        { type: 'separator' },
        command(t('menu.documentProperties'), 'documentProperties'),
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit', label: t('menu.quit') },
      ],
    },
    {
      label: t('menu.edit'),
      // The page handles these keys itself, so that text fields keep their own.
      submenu: [
        shown(t('menu.undo'), 'undo', 'CmdOrCtrl+Z'),
        shown(t('menu.redo'), 'redo', isMac ? 'Cmd+Shift+Z' : 'Ctrl+Y'),
        { type: 'separator' },
        shown(t('menu.cut'), 'cut', 'CmdOrCtrl+X'),
        shown(t('menu.copy'), 'copy', 'CmdOrCtrl+C'),
        shown(t('menu.copyAsImage'), 'copyAsImage', 'CmdOrCtrl+Shift+C'),
        shown(t('menu.paste'), 'paste', 'CmdOrCtrl+V'),
        shown(t('menu.delete'), 'delete', 'Delete'),
        shown(t('menu.selectAll'), 'selectAll', 'CmdOrCtrl+A'),
        { type: 'separator' },
        command(t('menu.duplicateBlock'), 'duplicateBlock', 'CmdOrCtrl+D'),
        command(t('menu.removeChords'), 'removeChords'),
      ],
    },
    {
      label: t('menu.insert'),
      submenu: [
        command(t('menu.insertMeasure'), 'insertMeasure'),
        command(t('menu.appendMeasure'), 'appendMeasure'),
        command(t('menu.deleteMeasures'), 'deleteMeasures'),
        { type: 'separator' },
        shown(t('menu.lyrics'), 'lyrics', 'CmdOrCtrl+L'),
        shown(t('menu.chord'), 'chord', 'CmdOrCtrl+K'),
        { type: 'separator' },
        shown(t('menu.slur'), 'slur', 'S'),
        shown(t('menu.crescendo'), 'crescendo', '<'),
        shown(t('menu.diminuendo'), 'diminuendo', '>'),
        command(t('menu.ottavaUp'), 'ottavaUp'),
        command(t('menu.ottavaDown'), 'ottavaDown'),
        command(t('menu.pedal'), 'pedal'),
      ],
    },
    {
      label: t('menu.view'),
      submenu: [
        {
          label: t('menu.zoomIn'),
          accelerator: 'CmdOrCtrl+=',
          click: () => {
            send('zoomIn');
          },
        },
        {
          label: t('menu.zoomOut'),
          accelerator: 'CmdOrCtrl+-',
          click: () => {
            send('zoomOut');
          },
        },
        {
          label: t('menu.zoomActual'),
          accelerator: 'CmdOrCtrl+1',
          click: () => {
            send('zoomActual');
          },
        },
        {
          label: t('menu.zoomFitPage'),
          accelerator: 'CmdOrCtrl+0',
          click: () => {
            send('zoomFitPage');
          },
        },
        {
          label: t('menu.zoomFitWidth'),
          click: () => {
            send('zoomFitWidth');
          },
        },
        { type: 'separator' },
        command(t('menu.panelDocument'), 'togglePanelDocument', 'CmdOrCtrl+Shift+1'),
        command(t('menu.panelProperties'), 'togglePanelProperties', 'CmdOrCtrl+Shift+2'),
        { type: 'separator' },
        {
          label: t('menu.theme'),
          submenu: [
            radio(t('menu.themeSystem'), settings.theme === 'system', () => {
              update({ theme: 'system' });
            }),
            radio(t('menu.themeLight'), settings.theme === 'light', () => {
              update({ theme: 'light' });
            }),
            radio(t('menu.themeDark'), settings.theme === 'dark', () => {
              update({ theme: 'dark' });
            }),
          ],
        },
        {
          label: t('menu.language'),
          submenu: [
            radio(t('menu.languageSystem'), settings.language === 'system', () => {
              update({ language: 'system' });
            }),
            ...LANGUAGES.map((language) =>
              radio(t(`language.${language}`), settings.language === language, () => {
                update({ language });
              }),
            ),
          ],
        },
        {
          label: t('menu.noteNames'),
          submenu: [
            radio(t('menu.noteNamesLanguage'), settings.noteNames === 'language', () => {
              update({ noteNames: 'language' });
            }),
            ...NOTE_NAMES.map((names) =>
              radio(t(`noteNames.${names}`), settings.noteNames === names, () => {
                update({ noteNames: names });
              }),
            ),
          ],
        },
        ...(isDevelopment
          ? ([
              { type: 'separator' },
              { role: 'toggleDevTools', label: t('menu.toggleDevTools') },
            ] satisfies MenuItemConstructorOptions[])
          : []),
      ],
    },
    {
      label: t('menu.play'),
      // Space belongs to the page, so that a focused button or field keeps its own meaning (PLY-1).
      submenu: [
        shown(t('menu.playPause'), 'playPause', 'Space'),
        shown(t('menu.stop'), 'stop', 'Shift+Space'),
        { type: 'separator' },
        command(t('menu.metronome'), 'toggleMetronome'),
        command(t('menu.countIn'), 'toggleCountIn'),
        command(t('menu.audition'), 'toggleAudition'),
      ],
    },
    {
      label: t('menu.help'),
      role: 'help',
      submenu: [command(t('menu.quickGuide'), 'quickGuide', 'F1'), command(t('menu.aboutLicenses'), 'about')],
    },
  ];
  return template;
}
