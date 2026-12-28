export {};

declare global {
  var guideThemeAtBody: string | null;
  var comparisonMessages: {
    id: number;
    type: 'visual-sample' | 'visual-highlight';
  }[];
  var recordedClicks: number;
  var respond: () => void;
  var release: () => void;
  var finish: () => void;
}
