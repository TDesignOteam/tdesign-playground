import './panel-divider.less';

export * from './TooltipIcon';

export function openGuide(section: string) {
  window.open(import.meta.env.BASE_URL + 'guide/#' + section, '_blank', 'noopener,noreferrer');
}
