import { useEffect, useRef, useState } from 'react';

import { useCompiler } from '@app/modules/editor';
import { checkpoint, previous } from '@app/modules/editor/history';
import { useProject } from '@app/project';
import { useWorkspaceCompilation } from '@app/store/workspace';

import type { EditorView } from 'codemirror';
import type { Environment } from '@common/project';

export function useWorkspaceSource(environment: Environment, source: string | undefined, blocked: boolean) {
  const { examples } = useProject();
  const compiledExample = examples[environment.exampleFile];
  const example = compiledExample.source;
  const initialSource = source ?? example;

  const editor = useRef<EditorView | null>(null);
  const [draft, setDraft] = useState(initialSource);
  const [history, setHistory] = useState([initialSource]);

  useEffect(() => {
    if (draft === history.at(-1)) return;

    const timer = setTimeout(() => setHistory(current => checkpoint(current, draft)), 1000);
    return () => clearTimeout(timer);
  }, [draft, history]);

  function rollback() {
    const view = editor.current;
    if (!view) return;

    const saved = previous(history, view.state.doc.toString());
    setHistory(saved);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: saved.at(-1)! } });
  }

  const { artifact, compiling, error, updateCompilation } = useWorkspaceCompilation();

  const compile = useCompiler(compiledExample, updateCompilation);

  useEffect(() => {
    // 分享页必须由用户主动运行，即使分享的源码与内置示例相同
    if (!blocked && !artifact && !compiling && !error) compile(initialSource);
  }, [blocked, artifact, compiling, error, compile, initialSource]);

  function run() {
    if (compiling) return;

    compile(editor.current?.state.doc.toString() ?? draft, artifact ? Date.now() : 0);
  }

  function reset(frozen: boolean) {
    const view = editor.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: example } });
    // 还原源码会保留分享者指定的依赖，首次执行仍需明确运行
    if (!frozen && (!blocked || artifact)) compile(example);
  }

  return {
    artifactId: artifact?.id,
    rollback,
    undoCount: Math.min(5, history.length - Number(history.at(-1) === draft)),
    canReset: draft !== example,
    compiling,
    draft,
    // 草稿与最近一次编译产物不一致时视为已编辑
    edited: draft !== (artifact?.source ?? initialSource),
    editor,
    error,
    initialSource,
    reset,
    compileForReplay() {
      // 先撤下旧产物，避免复现准备阶段收到上一次运行的就绪通知
      updateCompilation({ artifact: null });
      compile(draft, Date.now());
    },
    run,
    setDraft,
    started: Boolean(artifact || compiling || error),
  };
}
