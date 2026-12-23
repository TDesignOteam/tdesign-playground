import assert from 'node:assert/strict';
import test from 'node:test';

import { example } from './helpers/workspace';

test('放大与恢复面板时平滑调整预览宽度', async (t) => {
  const page = await example(t);
  const panel = page.locator('.preview-grid__panel').first();
  const toggle = page.locator('[data-preview-id="1"] .version-card__actions .tooltip-icon').first();

  async function animate() {
    const before = (await panel.boundingBox())!.width;
    await toggle.click();
    await page.waitForFunction(() => {
      const panel = document.querySelector('.preview-grid__panel');
      return panel?.getAnimations().some(animation => animation.playState === 'running');
    });
    await page.waitForFunction(() => !document.querySelector('.preview-grid__panel')?.getAnimations().some(animation => animation.playState === 'running'));
    return { before, after: (await panel.boundingBox())!.width };
  }

  const expanded = await animate();
  assert.ok(expanded.after > expanded.before);
  const restored = await animate();
  assert.ok(restored.after < restored.before);
});
