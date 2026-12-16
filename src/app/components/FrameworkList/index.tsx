import { ArrowRightIcon } from 'tdesign-icons-react';

import tdesignLogo from '@assets/images/tdesign.svg?no-inline';
import { libraryPackage, RUNTIMES } from '@common/framework';

import { GuideButton } from '../UsageGuide';

import type { Framework } from '@common/framework';

import './index.less';

const frameworks: Framework[] = ['vue-next', 'vue', 'react'];

export function FrameworkList() {
  return (
    <main className="framework-list">
      <div className="right-4 top-4 absolute"><GuideButton /></div>
      <h1>
        <img alt="" height={36} src={tdesignLogo} width={36} />
        TDesign Playground
      </h1>
      <h2>选择框架，打开示例</h2>
      <nav aria-label="框架模板">
        {frameworks.map(framework => (
          <a key={framework} href={`?framework=${framework}`}>
            <strong>{RUNTIMES[framework].label}</strong>
            <ArrowRightIcon size="22px" />
            <code>{libraryPackage(framework)}</code>
          </a>
        ))}
      </nav>
    </main>
  );
}
