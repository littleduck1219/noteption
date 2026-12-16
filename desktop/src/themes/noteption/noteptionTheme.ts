import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral/built';

/** noteption: quiet monochrome materials, native Korean typography, shared app density. */
export const noteptionTheme = defineTheme({
 name: 'noteption',
 extends: neutralTheme,
 typography: {scale: {base: 14, ratio: 1.18}, body: {family: '-apple-system', fallbacks: 'BlinkMacSystemFont, Apple SD Gothic Neo, Segoe UI, sans-serif'}, heading: {family: '-apple-system', fallbacks: 'BlinkMacSystemFont, Apple SD Gothic Neo, Segoe UI, sans-serif'}},
 motion: {fast: 130, medium: 220, ratio: 1.5, slow: 320, easing: 'cubic-bezier(.16,1,.3,1)'},
 radius: {base: 8, multiplier: 1},
 tokens: {
  "--color-background-body": [
    "#f5f5f4",
    "#09090b"
  ],
  "--color-background-surface": [
    "#ffffff",
    "#111113"
  ],
  "--color-background-card": [
    "#ffffff",
    "#18181b"
  ],
  "--color-background-muted": [
    "#fafaf9",
    "#0c0c0e"
  ],
  "--color-text-primary": [
    "#18181b",
    "#ededef"
  ],
  "--color-text-secondary": [
    "#6b6b72",
    "#8e8e96"
  ],
  "--color-icon-primary": [
    "#18181b",
    "#ededef"
  ],
  "--color-icon-secondary": [
    "#6b6b72",
    "#8e8e96"
  ],
  "--color-accent": [
    "#2563eb",
    "#78a6ff"
  ],
  "--color-text-accent": [
    "#2563eb",
    "#78a6ff"
  ],
  "--color-icon-accent": [
    "#2563eb",
    "#78a6ff"
  ],
  "--color-on-accent": [
    "#ffffff",
    "#09090b"
  ],
  "--color-border": [
    "#e7e7e4",
    "#232327"
  ],
  "--color-border-control": [
    "#8d8d94",
    "#62626a"
  ],
  "--focus-outline-color": [
    "#2563eb",
    "#78a6ff"
  ],
  "--font-family-body": "-apple-system, BlinkMacSystemFont, \"Apple SD Gothic Neo\", \"Segoe UI\", sans-serif",
  "--font-family-heading": "var(--font-family-body)",
  "--text-body-size": "14px",
  "--text-supporting-size": "12px",
  "--text-label-size": "12px"
},
 localTokens: {
  "--bg": [
    "#f5f5f4",
    "#09090b"
  ],
  "--surface": [
    "#ffffff",
    "#111113"
  ],
  "--raised": [
    "#ffffff",
    "#18181b"
  ],
  "--sunken": [
    "#fafaf9",
    "#0c0c0e"
  ],
  "--hover": [
    "#f4f4f3",
    "#18181b"
  ],
  "--selected": ["#eaf1ff", "#1b2942"],
  "--ink": [
    "#18181b",
    "#ededef"
  ],
  "--body": [
    "#27272a",
    "#d4d4d8"
  ],
  "--muted": [
    "#6b6b72",
    "#8e8e96"
  ],
  "--line": [
    "#e7e7e4",
    "#232327"
  ],
  "--line-strong": [
    "#d4d4d0",
    "#3a3a40"
  ],
  "--control-line": [
    "#8d8d94",
    "#62626a"
  ],
  "--accent": ["#2563eb", "#78a6ff"],
  "--on-accent": ["#ffffff", "#101827"],
  "--accent-hover": ["#1d4ed8", "#9bbdff"],
  "--focus": ["#2563eb", "#78a6ff"],
  "--track": [
    "#ededeb",
    "#141416"
  ],
  "--success": [
    "#15803d",
    "#7dd3a0"
  ],
  "--success-bg": [
    "#effaf2",
    "#0f1f17"
  ],
  "--warning": [
    "#a15c07",
    "#e9bf6e"
  ],
  "--warning-bg": [
    "#fdf6e7",
    "#221b0d"
  ],
  "--danger": [
    "#b91c1c",
    "#f29a96"
  ],
  "--danger-bg": [
    "#fdf0ef",
    "#261212"
  ],
  "--selection": [
    "#e4e4e7",
    "#3f3f46"
  ],
  "--scrim": [
    "rgba(24, 24, 27, .18)",
    "rgba(0, 0, 0, .6)"
  ],
  "--shadow-xs": "0 1px 2px rgba(24, 24, 27, .06)",
  "--shadow-sm": "0 1px 2px rgba(24, 24, 27, .05), 0 2px 6px rgba(24, 24, 27, .05)",
  "--shadow-md": "0 1px 2px rgba(24, 24, 27, .04), 0 6px 16px -4px rgba(24, 24, 27, .08), 0 16px 40px -12px rgba(24, 24, 27, .10)",
  "--shadow-lg": "0 2px 6px rgba(24, 24, 27, .05), 0 24px 64px -16px rgba(24, 24, 27, .22)",
  "--panel-edge": "none",
  "--floating-edge": "none",
  "--segment-surface": [
    "var(--surface)",
    "var(--raised)"
  ],
  "--segment-shadow": [
    "var(--shadow-sm)",
    "inset 0 0 0 1px var(--line-strong)"
  ],
  "--status-tooltip-gap": "8px",
  "--status-tooltip-inset": "8px",
  "--status-tooltip-width": "340px",
  "--status-tooltip-padding": "12px",
  "--status-tooltip-layer": "60",
  "--project-health-height": "22px",
  "--project-health-radius": "999px",
  "--project-health-padding": "8px",
  "--project-health-docs-width": "88px",
  "--project-health-source-width": "116px",
  "--project-health-outline": "1px",
  "--page-header-top": "28px",
  "--page-header-bottom": "24px",
  "--page-copy-gap": "4px",
  "--page-controls-gap": "16px",
  "--control-row-height": "36px",
  "--settings-measure": "760px",
  "--settings-input-gap": "8px",
  "--settings-item-gap": "24px",
  "--settings-group-gap": "32px",
  "--sidebar-utility-inset": "16px",
  "--sidebar-utility-gap": "12px",
  "--reading-gutter": "24px",
  "--settings-section-gap": "20px",
  "--settings-field-gap": "12px",
  "--settings-heading-size": "17px",
  "--titlebar-height": "32px",
  "--titlebar-controls-inset": "84px",
  "--titlebar-control-size": "28px",
  "--titlebar-gap": "8px",
  "--titlebar-line": "1px",
  "--titlebar-pressed-opacity": "0.8",
  "--fast": "130ms",
  "--normal": "220ms",
  "--scene": "320ms",
  "--ease": "cubic-bezier(.16,1,.3,1)",
  "--radius-control": "6px",
  "--radius-field": "8px",
  "--radius-panel": "12px",
  "--workspace-max": "1440px",
  "--workspace-inset": "32px",
  "--reading-measure": "72ch",
  "--glass-overlay": [
    "rgba(255,255,255,.74)",
    "rgba(22,22,25,.74)"
  ],
  "--glass-panel": [
    "rgba(255,255,255,.88)",
    "rgba(22,22,25,.88)"
  ],
  "--glass-toolbar": [
    "rgba(250,250,249,.92)",
    "rgba(17,17,19,.92)"
  ],
  "--glass-edge": [
    "rgba(50,50,45,.1)",
    "rgba(255,255,255,.12)"
  ],
  "--glass-reflection": [
    "rgba(255,255,255,.7)",
    "rgba(255,255,255,.035)"
  ],
  "--glass-depth": "0 16px 48px rgba(0,0,0,.12)",
  "--glass-inset": "inset 0 1px 0 var(--glass-reflection)",
  "--glass-blur": "12px"
}
});
