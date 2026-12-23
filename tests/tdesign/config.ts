import assert from 'node:assert/strict';
import test from 'node:test';

import { parsePkg, versionLink } from '@app/modules/preview/utils/versions';
import { project } from '@app/tdesign';

test('三个框架保留正式版链接、测试包简写与所属仓库校验', () => {
  assert.deepEqual(project.environments.map(env => env.framework), ['vue-next', 'vue', 'react']);
  for (const environment of project.environments) {
    const { framework, version } = environment;
    const name = 'tdesign-' + framework;
    const repo = 'Tencent/' + name;
    assert.equal(versionLink(version, environment)!.href, 'https://www.npmjs.com/package/' + name + '/v/' + version);
    for (const prefix of ['', 'Tencent/', repo + '/']) {
      const url = 'https://pkg.pr.new/' + prefix + name + '@123';
      assert.equal(versionLink(url, environment)!.href, 'https://github.com/' + repo + '/pull/123');
    }

    const headSha = 'a'.repeat(40);
    const link = versionLink(`https://pkg.pr.new/${name}@${headSha}`, environment, { headSha, number: 42, base: 'main', baseSha: 'b'.repeat(40), repo, title: '' });
    assert.equal(link!.label, 'PR #42 · aaaaaaa');
    assert.equal(link!.href, 'https://github.com/' + repo + '/commit/' + headSha);
    for (const prefix of ['other/', 'Tencent/other/', 'other/' + name + '/']) {
      assert.equal(parsePkg('https://pkg.pr.new/' + prefix + name + '@123', environment), undefined);
    }
  }
});

test('环境绑定只为 Vue 3 Chat 声明附加样式与主库模块', () => {
  for (const env of project.environments) {
    const chat = env.extension!('@tdesign-' + env.framework + '/chat');
    assert.equal(Boolean(chat), env.framework !== 'vue');
    assert.equal(Boolean(chat?.style && chat.libraryImport), env.framework === 'vue-next');
    assert.equal(env.extension!('@tdesign/shared', 'Tencent/tdesign-react')!.verifyRepository, true);
    assert.equal(env.extension!('@tdesign/shared', 'other/tdesign-react'), undefined);
    assert.equal(env.bundleImport!('/omi@^7.2.0?target=es2022'), 'omi@7.2.0');
    assert.equal(env.bundleImport!('/omi@^8.2.0?target=es2022'), undefined);
  }
});
