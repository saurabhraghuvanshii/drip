import type { Design } from './design';

export type Rule = {
  id: string;
  /** What the user asked for. Manual and visual rules get a fixed label. */
  prompt: string;
  /** Raw CSS. Empty for visual-design rules, whose CSS is generated from `design`. */
  css: string;
  enabled: boolean;
  createdAt: number;
  /** Present only on the site's visual-design rule. */
  design?: Design;
  /** Selector of the element the user picked when asking the AI, if any; reused by Regenerate. */
  target?: string;
};

export type Settings = {
  baseUrl: string;
  model: string;
  apiKey: string;
  /** Attach a screenshot of the visible page to AI requests (vision models only). Off unless chosen. */
  sendScreenshot?: boolean;
};
