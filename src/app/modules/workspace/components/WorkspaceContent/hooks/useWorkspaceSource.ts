import { useEffect, useRef, useState } from 'react';

import { useCompiler } from '@app/modules/editor';
import { useWorkspaceCompilation, useWorkspacePanelList } from '@app/store/workspace';
import { exampleSources } from '@assets/examples';
import { BUILTIN } from '@common/builtin';

import type { EditorView } from 'codemirror';
import type { Framework } from '@common/framework';

export function useWorkspaceSource(framework: Framework, source: string | undefined, blocked: boolean) {
  const example = exampleSources[framework];
  const initialSource = source ?? example;

  const editor = useRef<EditorView | null>(null);
  const [draft, setDraft] = useState(initialSource);

  const { artifact, compiling, error, updateCompilation } = useWorkspaceCompilation();

  const compile = useCompiler(framework, updateCompilation);
  const { panels } = useWorkspacePanelList();
  const dynamic = panels.length > 1 || panels[0].version !== BUILTIN[framework] || initialSource !== example;

  useEffect(() => {
    // 切换版本或添加面板时只运行原示例，未提交的草稿和分享内容需手动运行
    if (!blocked && dynamic && !artifact && !compiling && !error) compile(initialSource);
  }, [blocked, dynamic, artifact, compiling, error, compile, initialSource]);

  function run() {
    if (compiling) return;

    compile(editor.current?.state.doc.toString() ?? draft, artifact ? Date.now() : 0);
  }

  function reset() {
    const view = editor.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: example } });
    compile(example);
  }

  return {
    canReset: draft !== example,
    compiling,
    draft,
    // 草稿与最近一次编译产物不一致时视为已编辑
    edited: draft !== (artifact?.source ?? initialSource),
    editor,
    error,
    initialSource,
    reset,
    run,
    setDraft,
    started: Boolean(artifact || compiling || error),
  };
}
