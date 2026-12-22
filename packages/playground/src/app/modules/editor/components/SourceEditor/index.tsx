import { useEffect, useRef } from 'react';
import { basicSetup, EditorView } from 'codemirror';
import { indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { vue } from '@codemirror/lang-vue';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { Compartment } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { tags } from '@lezer/highlight';

import type { FC, KeyboardEvent, MutableRefObject } from 'react';
import type { Framework } from '@common/framework';

interface Props {
  editor: MutableRefObject<EditorView | null>;
  framework: Framework;
  initialSource: string;
  wrap: boolean;
  onChange: (source: string) => void;
  onRun: () => void;
}

const WRAPPING = new Compartment();

const SOURCE_HIGHLIGHTING = syntaxHighlighting(HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword], color: 'light-dark(#708, #c9a3ff)' },
  { tag: [tags.atom, tags.bool, tags.number], color: 'light-dark(#219, #f8ba8c)' },
  { tag: [tags.string, tags.regexp, tags.escape], color: 'light-dark(#a11, #f3a5ab)' },
  { tag: [tags.typeName, tags.className, tags.tagName, tags.namespace], color: 'light-dark(#085, #9bdeb9)' },
  {
    tag: [tags.definition(tags.variableName), tags.function(tags.variableName), tags.propertyName],
    color: 'light-dark(var(--td-text-color-link), var(--td-brand-color-9))',
  },
  { tag: [tags.comment, tags.meta], color: 'var(--td-text-color-secondary)' },
]));

const SOURCE_THEME = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--td-bg-color-container)',
    color: 'var(--td-text-color-primary)',
    fontSize: 'var(--td-font-size-body-medium)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-content': { padding: 'var(--td-size-6) 0', caretColor: 'var(--td-brand-color)' },
  '.cm-scroller': { marginInlineEnd: 'var(--td-size-5)', fontFamily: 'var(--mono)', lineHeight: 'var(--td-line-height-body-medium)' },
  '.cm-gutters': {
    backgroundColor: 'var(--td-bg-color-secondarycontainer)',
    color: 'var(--td-text-color-placeholder)',
    border: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 var(--td-size-4) 0 var(--td-size-5)' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--td-bg-color-container-hover)' },
  '&.cm-hasSelection .cm-activeLine, &.cm-hasSelection .cm-activeLineGutter': { backgroundColor: 'transparent' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--td-brand-color)' },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
    backgroundColor: 'var(--td-brand-color-focus)',
  },
  '.cm-panels': { backgroundColor: 'var(--td-bg-color-secondarycontainer)', color: 'var(--td-text-color-primary)' },
  '.cm-panels-top, .cm-panels-bottom': { borderColor: 'var(--td-component-stroke)' },
  '.cm-panels .cm-textfield, .cm-panels .cm-button': {
    border: '1px solid var(--td-component-border)',
    borderRadius: 'var(--td-radius-default)',
    background: 'var(--td-bg-color-container)',
  },
  '.cm-panels .cm-textfield::placeholder': { color: 'var(--td-text-color-placeholder)' },
  '.cm-panels .cm-button:hover': { background: 'var(--td-bg-color-container-hover)' },
  '.cm-panels .cm-button:active': { background: 'var(--td-bg-color-container-active)' },
  '.cm-panels :is(input, button):focus-visible': { outline: '2px solid var(--td-brand-color)' },
  '.cm-search input[type=checkbox]': { accentColor: 'var(--td-brand-color)' },
  '.cm-searchMatch': { backgroundColor: 'var(--td-warning-color-light)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--td-brand-color-focus)' },
  '.cm-line': { paddingLeft: 'var(--td-size-5)' },
});

export const SourceEditor: FC<Props> = ({ editor, framework, initialSource, onChange, onRun, wrap }) => {
  const container = useRef<HTMLDivElement>(null);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      onRun();
    }
  }

  useEffect(() => {
    if (!container.current) return;

    const view = new EditorView({
      doc: initialSource,
      parent: container.current,
      extensions: [
        basicSetup,
        WRAPPING.of(EditorView.lineWrapping),
        keymap.of([indentWithTab]),
        indentUnit.of('  '),
        framework === 'react' ? javascript({ jsx: true, typescript: true }) : vue(),
        SOURCE_HIGHLIGHTING,
        SOURCE_THEME,
        EditorView.editorAttributes.of(view => ({
          class: view.state.selection.ranges.some(range => !range.empty) ? 'cm-hasSelection' : '',
        })),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange(update.state.doc.toString());
        }),
      ],
    });

    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [editor, framework, initialSource, onChange]);

  useEffect(() => {
    const view = editor.current;
    if (!view) return;

    const enabled = WRAPPING.get(view.state) === EditorView.lineWrapping;
    if (enabled === wrap) return;

    view.dispatch({ effects: WRAPPING.reconfigure(wrap ? EditorView.lineWrapping : []) });
  }, [editor, wrap]);

  return (
    <div
      ref={container}
      className="min-h-0 min-w-0"
      onKeyDownCapture={handleKeyDown}
    />
  );
};
