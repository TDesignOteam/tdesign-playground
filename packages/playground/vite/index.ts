import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import UnoCSS from 'unocss/vite';

import { watchGeneratedPages } from './dev';
import { buildGuide } from './guide';
import { markdown } from './markdown';
import { buildPreviewPage, copyDependencies, examples } from './preview';

import type { ConfigEnv, UserConfig } from 'vite';
import type { ProjectConfig } from '@playground/common/config';

function getProcessCommand(pid: number) {
  try {
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function isProcessAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'ESRCH');
  }
}

/**
 * 判断 PID 目录是否仍属于正在运行的开发服务
 */
function isDevServerAlive(pid: number) {
  if (pid === process.pid) return true;
  if (!isProcessAlive(pid)) return false;

  const command = getProcessCommand(pid);
  // 读不到命令行时保守保留目录，避免误删仍在运行的服务产物
  if (!command) return true;
  return command.includes('vite');
}

async function removeGeneratedEntry(generated: URL, name: string) {
  await rm(new URL(name, generated), {
    recursive: true,
    force: true,
  });
}

/**
 * 清理已退出开发服务留下的 PID 目录
 */
async function removeDeadGeneratedRoots(generated: URL) {
  if (!existsSync(generated)) return;

  for (const name of readdirSync(generated)) {
    if (!/^\d+$/.test(name)) continue;

    const pid = Number(name);
    if (isDevServerAlive(pid)) continue;

    await removeGeneratedEntry(generated, name);
  }
}

/**
 * 为当前开发进程准备独立的生成目录，避免并行服务互相覆盖产物
 */
async function prepareServeGeneratedRoot(root: URL) {
  const generated = new URL('.generated/', root);
  await removeDeadGeneratedRoots(generated);

  const generatedRoot = new URL(`${process.pid}/`, generated);

  process.once('exit', () => {
    rmSync(generatedRoot, {
      recursive: true,
      force: true,
    });
  });

  return generatedRoot;
}

/**
 * 为构建准备稳定的生成目录，并回收已退出开发服务留下的 PID 目录
 */
async function prepareBuildGeneratedRoot(root: URL) {
  const generated = new URL('.generated/', root);
  await removeDeadGeneratedRoots(generated);
  return generated;
}

export async function playground(
  root: URL,
  project: ProjectConfig,
  command: ConfigEnv['command'],
): Promise<UserConfig> {
  const generatedRoot = command === 'serve'
    ? await prepareServeGeneratedRoot(root)
    : await prepareBuildGeneratedRoot(root);
  const destination = new URL('public/', generatedRoot);

  // 先复制应用静态资源，避免同名文件覆盖沙盒和文档产物
  const assets = new URL('public/', root);

  await rm(destination, {
    recursive: true,
    force: true,
  });
  if (existsSync(assets)) await cp(assets, destination, { recursive: true });

  const docs = new URL('docs/', root);
  const [previewSources] = await Promise.all([
    buildPreviewPage(root, destination, project.name),
    buildGuide(new URL('guide.md', docs), project, destination),
    cp(new URL('SKILL.md', docs), new URL('SKILL.md', destination)),
    ...project.environments.map(env => copyDependencies(env, root, destination)),
  ]);

  const config: UserConfig = {
    root: fileURLToPath(root),
    plugins: [
      examples(root, project.environments),
      markdown,
      UnoCSS({ configFile: fileURLToPath(new URL('../uno.config.ts', import.meta.url)) }),
      watchGeneratedPages(root, destination, project, previewSources),
    ],
    // 开发时提前扫描按需启动的 Worker，避免首次编译时重新优化依赖并刷新页面
    optimizeDeps: {
      entries: [
        'index.html',
        fileURLToPath(new URL('../src/core/modules/**/*worker.ts', import.meta.url)),
      ],
    },
    resolve: {
      tsconfigPaths: true,
      dedupe: ['react', 'react-dom'],
    },
    publicDir: fileURLToPath(destination),
    worker: { format: 'es' },
  };

  if (command === 'serve') {
    // 并行开发服务使用独立缓存，避免依赖预构建互相干扰
    config.cacheDir = fileURLToPath(new URL('vite/', generatedRoot));
  }
  return config;
}
