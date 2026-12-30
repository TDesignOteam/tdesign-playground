import { useEffect, useEffectEvent, useRef } from 'react';
import { basicSetup, EditorView } from 'codemirror';
import { indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { vue } from '@codemirror/lang-vue';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { Compartment } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { tags } from '@lezer/highlight';

import type { FC, KeyboardEvent, RefObject } from 'react';
import type { Framework } from '../../../../../common/framework';

interface Props {
  draft: string;
  editor: RefObject<EditorView | null>;
  framework: Framework;
  wrap: boolean;
  onChange: (source: string) => void;
  onRun: () => void;
}

const WRAPPING = new Compartment();

const SOURCE_HIGHLIGHTING = syntaxHighlighting(HighlightStyle.define([
  {
    color: 'light-dark(#708, #c9a3ff)',
    tag: [tags.keyword, tags.operatorKeyword],
  },
  {
    color: 'light-dark(#219, #f8ba8c)',
    tag: [tags.atom, tags.bool, tags.number],
  },
  {
    color: 'light-dark(#a11, #f3a5ab)',
    tag: [tags.string, tags.regexp, tags.escape],
  },
  {
    color: 'light-dark(#085, #9bdeb9)',
    tag: [tags.typeName, tags.className, tags.tagName, tags.namespace],
  },
  {
    color: 'light-dark(var(--td-text-color-link), var(--td-brand-color-9))',
    tag: [tags.definition(tags.variableName), tags.function(tags.variableName), tags.propertyName],
  },
  {
    color: 'var(--td-text-color-secondary)',
    tag: [tags.comment, tags.meta],
  },
]));

const SOURCE_THEME = EditorView.theme({
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--td-bg-color-container-hover)' },
  '.cm-content': {
    caretColor: 'var(--td-brand-color)',
    padding: 'var(--td-size-6) 0',
  },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--td-brand-color)' },
  '.cm-gutters': {
    backgroundColor: 'var(--td-bg-color-secondarycontainer)',
    border: 'none',
    color: 'var(--td-text-color-secondary)',
  },
  '.cm-line': { paddingLeft: 'var(--td-size-5)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 var(--td-size-4) 0 var(--td-size-5)' },
  '.cm-panels': {
    backgroundColor: 'var(--td-bg-color-secondarycontainer)',
    color: 'var(--td-text-color-primary)',
  },
  '.cm-panels-top, .cm-panels-bottom': { borderColor: 'var(--td-component-stroke)' },
  '.cm-panels :is(input, button):focus-visible': { outline: '2px solid var(--td-brand-color)' },
  '.cm-panels .cm-button:active': { background: 'var(--td-bg-color-secondarycomponent-hover)' },
  '.cm-panels .cm-button:hover:not(:active)': { background: 'var(--td-bg-color-component-hover)' },
  '.cm-panels .cm-textfield, .cm-panels .cm-button': {
    background: 'var(--td-bg-color-container)',
    border: '1px solid var(--td-component-border)',
    borderRadius: 'var(--td-radius-default)',
  },
  '.cm-panels .cm-textfield::placeholder': { color: 'var(--td-text-color-placeholder)' },
  '.cm-scroller': {
    fontFamily: 'var(--mono)',
    lineHeight: 'var(--td-line-height-body-medium)',
    marginInlineEnd: 'var(--td-size-5)',
  },
  '.cm-search input[type=checkbox]': { accentColor: 'var(--td-brand-color)' },
  '.cm-searchMatch': { backgroundColor: 'var(--td-warning-color-light)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--td-brand-color-focus)' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
    backgroundColor: 'var(--td-brand-color-focus)',
  },
  '&': {
    backgroundColor: 'var(--td-bg-color-container)',
    color: 'var(--td-text-color-primary)',
    fontSize: 'var(--td-font-size-body-medium)',
    height: '100%',
  },
  '&.cm-focused': { outline: 'none' },
  '&.cm-hasSelection .cm-activeLine, &.cm-hasSelection .cm-activeLineGutter': { backgroundColor: 'transparent' },
});

export const SourceEditor: FC<Props> = ({ draft, editor, framework, wrap, onChange, onRun }) => {
  const container = useRef<HTMLDivElement>(null);
  // 仅在重建编辑器时读取最新草稿，输入时保留现有视图和撤销历史
  const readDraft = useEffectEvent(() => draft);

  useEffect(() => {
    if (!container.current) return;

    const view = new EditorView({
      doc: readDraft(),
      extensions: [
        basicSetup,
        WRAPPING.of(EditorView.lineWrapping),
        keymap.of([indentWithTab]),
        indentUnit.of('  '),
        framework === 'react'
          ? javascript({
              jsx: true,
              typescript: true,
            })
          : vue(),
        SOURCE_HIGHLIGHTING,
        SOURCE_THEME,
        EditorView.editorAttributes.of(view => ({
          class: view.state.selection.ranges.some(range => !range.empty) ? 'cm-hasSelection' : '',
        })),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange(update.state.doc.toString());
        }),
      ],
      parent: container.current,
    });

    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [editor, framework, onChange]);

  useEffect(() => {
    const view = editor.current;
    if (!view) return;

    const enabled = WRAPPING.get(view.state) === EditorView.lineWrapping;
    if (enabled === wrap) return;

    view.dispatch({ effects: WRAPPING.reconfigure(wrap ? EditorView.lineWrapping : []) });
  }, [editor, wrap]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      onRun();
    }
  }

  return (
    <div
      ref={container}
      className="min-h-0 min-w-0"
      onKeyDownCapture={handleKeyDown}
    />
  );
};
