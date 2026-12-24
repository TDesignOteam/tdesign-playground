import type { RunMessage } from '../../../common/protocol';

type Factory = (require: (name: string) => unknown, module: { exports: unknown }, exports: unknown) => void;

const keys = ['runtime', 'compositionApi', 'library', 'icons', 'javascript'] as const;

export type Program = Pick<RunMessage, 'framework' | 'version'> & {
  compositionApi?: Factory;
  extensions?: Record<string, Factory>;
  icons?: Factory;
  javascript: Factory;
  library: Factory;
  runtime?: Factory;
};

// 每个沙盒仅加载一个普通脚本，Vue 2 的渲染函数需要非严格模式
export async function loadProgram(message: RunMessage): Promise<Program> {
  const { framework, version } = message;
  const factories = keys.filter(key => message[key] !== undefined).map((key) => {
    const exposeVue = key === 'runtime' && framework === 'vue-next' ? 'module.exports = Vue;' : '';
    return `${key}: function(require,module,exports){\n${message[key]}\n${exposeVue}\n}`;
  });

  if (message.extensions) {
    // 仅在 扩展模块内屏蔽沙盒不可用的存储，不改动示例的 window
    const modules = Object.entries(message.extensions).map(([name, script]) => (
      JSON.stringify(name) + ': function(require,module,exports,localStorage){\n' + script + '\n}'
    ));

    factories.push('extensions: {' + modules.join(',') + '}');
  }

  const script = document.createElement('script') as HTMLScriptElement & { program?: Omit<Program, 'framework' | 'version'> };
  // 在任何模块执行前叠加更严格的 CSP，关闭后续脚本加载
  const source = `document.currentScript.lock();\ndocument.currentScript.program = {${factories.join(',')}};`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));

  try {
    Object.assign(script, {
      lock() {
        const policy = document.createElement('meta');
        policy.httpEquiv = 'Content-Security-Policy';
        policy.content = 'script-src \'none\'';
        document.head.append(policy);
      },
    });
    await new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('预览脚本加载失败。'));
      script.src = url;
      document.head.append(script);
    });
    if (!script.program) throw new Error('请检查预览脚本语法。');
    return { framework, version, ...script.program };
  } finally {
    URL.revokeObjectURL(url);
    script.remove();
  }
}
