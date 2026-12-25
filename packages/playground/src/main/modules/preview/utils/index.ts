export * from './runtime';
export * from './versions';

export function previewNumber(position: number) {
  return String(position).padStart(2, '0');
}
