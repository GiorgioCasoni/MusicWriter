import { setBlockProperties } from '../../core/commands/blocks';
import type { TextBlock } from '../../core/model/schema';
import { editorStore } from '../editor/store';
import { useT } from '../i18n';
import { Choice } from '../panels/fields';

/** Style and alignment of a free text block; the text itself is written on the page. */
export function TextProperties({ block }: { block: TextBlock }) {
  const t = useT();
  const set = (properties: Partial<Pick<TextBlock, 'style' | 'align'>>): void => {
    editorStore.getState().dispatch(setBlockProperties, { blockId: block.id, properties });
  };
  return (
    <section className="properties-section" aria-label={t('blocks.text')}>
      <h3>{t('blocks.text')}</h3>
      <Choice
        label={t('text.style')}
        value={block.style}
        testId="text-style"
        options={(['heading', 'body', 'note'] as const).map((value) => ({ value, label: t(`text.styles.${value}`) }))}
        onChange={(style) => {
          set({ style });
        }}
      />
      <Choice
        label={t('text.align')}
        value={block.align}
        testId="text-align"
        options={(['left', 'center', 'right'] as const).map((value) => ({ value, label: t(`text.aligns.${value}`) }))}
        onChange={(align) => {
          set({ align });
        }}
      />
    </section>
  );
}
