import { useEffect, useRef, useState } from 'react';

import { useCompiler } from '@app/modules/editor';
import { useProject } from '@app/project';
import { useWorkspaceCompilation, useWorkspacePanelList } from '@app/store/workspace';

import type { EditorView } from 'codemirror';
import type { Environment } from '@common/project';

export function useWorkspaceSource(environment: Environment, source: string | undefined, blocked: boolean) {
  const { examples } = useProject();
  const example = examples[environment.exampleFile];
  const initialSource = source ?? example;

  const editor = useRef<EditorView | null>(null);
  const [draft, setDraft] = useState(initialSource);

  const { artifact, compiling, error, updateCompilation } = useWorkspaceCompilation();

  const compile = useCompiler(environment.framework, updateCompilation);
  const { panels } = useWorkspacePanelList();
  const dynamic = panels.length > 1 || panels[0].version !== environment.version || initialSource !== example;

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
