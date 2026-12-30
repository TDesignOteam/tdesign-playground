import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const sha256 = data => createHash('sha256').update(data).digest('hex');
const root = 'dist-runner';
const output = 'dist/runner';
const paths = ['runner.html', 'preview.html', 'favicon.svg'];
for (const dir of ['assets', 'vendor']) {
  for (const entry of readdirSync(root + '/' + dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) paths.push(entry.parentPath.slice(root.length + 1) + '/' + entry.name);
  }
}
const files = Object.fromEntries(paths.sort().map(path => [path, sha256(readFileSync(root + '/' + path))]));
mkdirSync(output, { recursive: true });
const archive = output + '/runner.tar.gz';
// Pages 使用 GNU tar。忽略构建机时间和属主，内容未变时客户端无需重复下载。
const stable = process.platform === 'linux' ? ['--mtime=@0', '--owner=0', '--group=0', '--numeric-owner'] : [];
execFileSync('tar', [...stable, '--format=ustar', '-czf', archive, '-C', root, ...paths], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
const commit = process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
writeFileSync(output + '/version.json', JSON.stringify({ version: 1, commit, sha256: sha256(readFileSync(archive)), files }) + '\n');
