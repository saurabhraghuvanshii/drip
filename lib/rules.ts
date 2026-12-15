import { designToCss, normaliseDesign, type Design, type RuleCss } from './design';
import type { Rule } from './types';

// Pure helpers over one site's rule list. They never mutate their input.

export const DESIGN_LABEL = 'Visual design';
/** Label of rules written by hand in the CSS tab. */
export const MANUAL_LABEL = 'Manual CSS';

/** Rules made from an AI request, whose prompt can be replayed by Regenerate. */
export function canRegenerate(rule: Rule): boolean {
  return !rule.design && rule.prompt !== MANUAL_LABEL && rule.prompt.trim() !== '';
}

export function createRule(prompt: string, css: string, now: number, id: string): Rule {
  return { id, prompt, css, enabled: true, createdAt: now };
}

export function enabledRules(rules: Rule[]): Rule[] {
  return rules.filter((rule) => rule.enabled);
}

export function addRule(rules: Rule[], rule: Rule): Rule[] {
  return [...rules, rule];
}

export function removeRule(rules: Rule[], ruleId: string): Rule[] {
  return rules.filter((rule) => rule.id !== ruleId);
}

export function setRuleEnabled(rules: Rule[], ruleId: string, enabled: boolean): Rule[] {
  return rules.map((rule) => (rule.id === ruleId ? { ...rule, enabled } : rule));
}

/** A site has at most one visual-design rule; the Design tab edits it in place. */
export function findDesignRule(rules: Rule[]): Rule | undefined {
  return rules.find((rule) => rule.design !== undefined);
}

export function upsertDesign(rules: Rule[], design: Design, now: number, newId: string): Rule[] {
  const existing = findDesignRule(rules);
  if (existing) {
    return rules.map((rule) => (rule.id === existing.id ? { ...rule, design, enabled: true } : rule));
  }
  return [...rules, { ...createRule(DESIGN_LABEL, '', now, newId), design }];
}

export function ruleCss(rule: Rule): RuleCss {
  // Fill defaults: a design saved by an older version may lack newer options.
  return rule.design ? designToCss(normaliseDesign(rule.design)) : { main: rule.css, assets: '' };
}

/**
 * CSS already active on the site, for the model to build on. Each rule is
 * labelled with what the user asked for; labels are user text, so comment
 * terminators are removed to keep each one inside its comment.
 */
export function existingCssFor(rules: Rule[]): string {
  return enabledRules(rules)
    .map((rule) => {
      const css = ruleCss(rule).main.trim();
      if (!css) return '';
      const label = rule.prompt.replace(/\*\//g, '* /').replace(/\s+/g, ' ').slice(0, 120);
      return `/* ${label} */\n${css}`;
    })
    .filter(Boolean)
    .join('\n\n');
}
