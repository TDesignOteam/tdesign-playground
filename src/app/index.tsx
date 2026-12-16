import { createRoot } from 'react-dom/client';

import { parseShare, shareFramework, shareHash } from '@app/modules/share';
import { applyTheme, loadThemePreference } from '@common/theme';

import { App } from './App';
import { UsageGuide } from './components';
import { FrameworkList } from './components/FrameworkList';

export function mountApp(container: HTMLElement) {
  const root = createRoot(container);
  let activeKey: string | undefined;

  async function openWorkspace() {
    const hash = shareHash(location.hash);
    const url = new URL(location.href);

    // 早期 React 分享没有 framework，必须先检查分享数据。
    if (!hash && !url.searchParams.has('framework')) {
      activeKey = undefined;
      applyTheme(loadThemePreference());
      root.render(<UsageGuide><FrameworkList /></UsageGuide>);
      return;
    }

    const framework = shareFramework(location.search);
    const key = `${framework ?? 'invalid'}:${hash}`;
    if (key === activeKey) return;

    activeKey = key;

    const result = await parseShare(hash, framework);
    if (key !== activeKey) return;

    // 旧链接无需 pr，手工更改查询参数也不能改变关联的 PR。
    if (url.searchParams.has('pr')) {
      const review = result.snapshot?.review;

      if (review) {
        url.searchParams.set('pr', String(review.number));
      } else {
        url.searchParams.delete('pr');
      }

      history.replaceState(history.state, '', url);
    }

    root.render(<UsageGuide key={key}><App initialFramework={framework ?? 'react'} {...result} /></UsageGuide>);
  }

  openWorkspace();
  addEventListener('hashchange', openWorkspace);
  addEventListener('popstate', openWorkspace);
}
