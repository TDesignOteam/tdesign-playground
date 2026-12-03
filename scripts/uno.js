import { defineConfig, presetWind4 } from 'unocss';

export default defineConfig({
  presets: [presetWind4({ preflights: { reset: false } })],
  preflights: [
    {
      layer: 'base',
      getCSS: () => `
        :root {
          color-scheme: light;
          color: #202638;
          background: #f8f9fc;
          font: var(--td-font-body-medium, 14px/1.5 system-ui, -apple-system, BlinkMacSystemFont, sans-serif);
        }
        :root[theme-mode='dark'] {
          color-scheme: dark;
          color: var(--td-text-color-primary, #ffffffde);
          background: var(--td-bg-color-page, #181818);
        }
        body { margin: 0; padding: var(--td-size-6, 16px); }
        :where([data-playground-focus-visible]) { outline: auto 1px -webkit-focus-ring-color; }
      `,
    },
  ],
});
