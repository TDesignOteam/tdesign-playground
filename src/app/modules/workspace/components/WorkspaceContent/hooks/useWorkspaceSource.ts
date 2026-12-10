import { useRef, useState } from 'react';

import { exampleSources } from '../../../../../../assets/examples';
import { useWorkspaceCompilation } from '../../../../../store/workspace';
import { useCompiler } from '../../../../editor';

import type { EditorView } from 'codemirror';
import type { Framework } from '../../../../../../common/framework';

export function useWorkspaceSource(framework: Framework, source: string | undefined, blocked: boolean) {
  const example = exampleSources[framework];
  const initialSource = source ?? example;

  const editor = useRef<EditorView | null>(null);
  const [draft, setDraft] = useState(initialSource);

  const { artifact, compiling, error, updateCompilation } = useWorkspaceCompilation();

  const compile = useCompiler(framework, initialSource, blocked, updateCompilation);

  function runSource() {
    if (compiling) return;

    compile(editor.current?.state.doc.toString() ?? draft);
  }

  function resetSource() {
    const view = editor.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: example } });
    compile(example);
  }

  return {
    canReset: draft !== example,
    compiling,
    draft,
    // 草稿与最近一次编译产物不一致时视为已编辑
    edited: Boolean(artifact && draft !== artifact.source),
    editor,
    error,
    initialSource,
    resetSource,
    runSource,
    setDraft,
  };
}
