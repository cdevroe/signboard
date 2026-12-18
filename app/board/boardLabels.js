const BOARD_LABEL_COLOR_PALETTE = [
  { colorLight: '#f59e0b', colorDark: '#d97706' },
  { colorLight: '#a855f7', colorDark: '#7e22ce' },
  { colorLight: '#14b8a6', colorDark: '#0f766e' },
  { colorLight: '#ec4899', colorDark: '#be185d' },
  { colorLight: '#84cc16', colorDark: '#4d7c0f' },
  { colorLight: '#f97316', colorDark: '#c2410c' },
];

const DEFAULT_BOARD_THEME_BACKGROUNDS = Object.freeze({
  light: '#f7f8fa',
  dark: '#091102',
});

const DEFAULT_BOARD_THEME_PALETTES = Object.freeze({
  light: Object.freeze({
    boardBackground: '#f7f8fa',
    surface: '#ffffff',
    text: '#0f172a',
    muted: '#6b7280',
    border: '#e6e8ec',
    accent: '#0b5fff',
    accentText: '#ffffff',
    shadow: 'rgba(15, 23, 42, .04)',
    shadowCard: 'rgba(15, 23, 42, .06)',
  }),
  dark: Object.freeze({
    boardBackground: '#091102',
    surface: '#12200a',
    text: '#e8f0e5',
    muted: '#a0b3a3',
    border: '#1f2e17',
    accent: '#6fcf97',
    accentText: '#07130c',
    shadow: 'rgba(0, 0, 0, 0.45)',
    shadowCard: 'rgba(0, 0, 0, 0.55)',
  }),
});

const BOARD_THEME_STYLE_VAR_MAP = Object.freeze({
  light: Object.freeze({
    boardBackground: '--sb-light-bg',
    surface: '--sb-light-bg-card',
    text: '--sb-light-text',
    muted: '--sb-light-muted',
    border: '--sb-light-border',
    accent: '--sb-light-accent',
    accentText: '--sb-light-accent-contrast',
    shadow: '--sb-light-shadow',
    shadowCard: '--sb-light-shadow-card',
  }),
  dark: Object.freeze({
    boardBackground: '--sb-dark-bg',
    surface: '--sb-dark-bg-card',
    text: '--sb-dark-text',
    muted: '--sb-dark-muted',
    border: '--sb-dark-border',
    accent: '--sb-dark-accent',
    accentText: '--sb-dark-accent-contrast',
    shadow: '--sb-dark-shadow',
    shadowCard: '--sb-dark-shadow-card',
  }),
});

const SHORTCUT_ACTION_DEFINITIONS = Object.freeze({
  keyboardShortcuts: Object.freeze({ key: '/', usesPrimaryModifier: true }),
  addCard: Object.freeze({ key: 'N', usesPrimaryModifier: true }),
  addList: Object.freeze({ key: 'N', usesPrimaryModifier: true, shiftKey: true }),
  kanbanView: Object.freeze({ key: '1', usesPrimaryModifier: true }),
  tableView: Object.freeze({ key: '1', usesPrimaryModifier: true, altKey: true }),
  calendarView: Object.freeze({ key: '2', usesPrimaryModifier: true }),
  thisWeekView: Object.freeze({ key: '3', usesPrimaryModifier: true }),
  plannerDayView: Object.freeze({ key: '4', usesPrimaryModifier: true }),
  plannerAgendaView: Object.freeze({ key: '5', usesPrimaryModifier: true }),
  calendarCurrentBoardView: Object.freeze({ key: '2', usesPrimaryModifier: true, altKey: true }),
  thisWeekCurrentBoardView: Object.freeze({ key: '3', usesPrimaryModifier: true, altKey: true }),
  plannerDayCurrentBoardView: Object.freeze({ key: '4', usesPrimaryModifier: true, altKey: true }),
  plannerAgendaCurrentBoardView: Object.freeze({ key: '5', usesPrimaryModifier: true, altKey: true }),
  plannerToggle: Object.freeze({ key: 'P', usesPrimaryModifier: true, shiftKey: true }),
  focusSearch: Object.freeze({ key: 'F', usesPrimaryModifier: true }),
  switchBoard: Object.freeze({ key: 'K', usesPrimaryModifier: true }),
  boardSettings: Object.freeze({ key: ',', usesPrimaryModifier: true }),
  colorSchemePicker: Object.freeze({ key: 'T', usesPrimaryModifier: true, shiftKey: true }),
  toggleTheme: Object.freeze({ key: 'D', usesPrimaryModifier: true, shiftKey: true }),
  cycleColorScheme: Object.freeze({ key: 'C', usesPrimaryModifier: true, controlKeyOnMac: true, altKeyOnNonMac: true, shiftKey: true }),
  moveCardLeft: Object.freeze({ key: '[', usesPrimaryModifier: true, shiftKey: true }),
  moveCardRight: Object.freeze({ key: ']', usesPrimaryModifier: true, shiftKey: true }),
  archiveCard: Object.freeze({ key: 'Backspace', usesPrimaryModifier: true, altKey: true, shiftKey: true }),
  archiveBrowser: Object.freeze({ key: 'A', usesPrimaryModifier: true, shiftKey: true }),
  closeModals: Object.freeze({ key: 'Escape', usesPrimaryModifier: false }),
});

const SPOKEN_SHORTCUT_KEY_LABELS = Object.freeze({
  '/': 'slash',
  ',': 'comma',
  '[': 'left bracket',
  ']': 'right bracket',
  Escape: 'Escape',
  Backspace: 'Backspace',
});

function isPrimaryShortcutMacPlatform() {
  const platformValue = String(
    (
      typeof navigator !== 'undefined' &&
      navigator &&
      ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform)
    ) || ''
  ).toLowerCase();

  return platformValue.includes('mac');
}

function getShortcutDefinition(actionId) {
  return SHORTCUT_ACTION_DEFINITIONS[actionId] || null;
}

function getShortcutTokens(actionId, { spoken = false } = {}) {
  const definition = getShortcutDefinition(actionId);
  if (!definition) {
    return [];
  }

  const isMac = isPrimaryShortcutMacPlatform();
  const tokens = [];

  if (definition.usesPrimaryModifier) {
    tokens.push(spoken ? (isMac ? 'Command' : 'Control') : (isMac ? '⌘' : 'Ctrl'));
  }

  if (definition.controlKey || (definition.controlKeyOnMac && isMac)) {
    tokens.push(spoken ? 'Control' : (isMac ? '⌃' : 'Ctrl'));
  }

  if (definition.altKey || (definition.altKeyOnNonMac && !isMac)) {
    tokens.push(spoken ? (isMac ? 'Option' : 'Alt') : (isMac ? '⌥' : 'Alt'));
  }

  if (definition.shiftKey) {
    tokens.push(spoken ? 'Shift' : (isMac ? '⇧' : 'Shift'));
  }

  const keyLabel = spoken
    ? (SPOKEN_SHORTCUT_KEY_LABELS[definition.key] || definition.key)
    : definition.key;

  tokens.push(keyLabel);
  return tokens;
}

function getShortcutHintText(actionId) {
  const tokens = getShortcutTokens(actionId);
  if (tokens.length === 0) {
    return '';
  }

  return isPrimaryShortcutMacPlatform() ? tokens.join('') : tokens.join('+');
}

function getShortcutKeycapText(actionId) {
  const tokens = getShortcutTokens(actionId);
  return tokens.join(' + ');
}

function getShortcutAriaKeyshortcuts(actionId) {
  const definition = getShortcutDefinition(actionId);
  if (!definition) {
    return '';
  }

  const tokens = [];

  if (definition.usesPrimaryModifier) {
    tokens.push(isPrimaryShortcutMacPlatform() ? 'Meta' : 'Control');
  }

  if (definition.controlKey || (definition.controlKeyOnMac && isPrimaryShortcutMacPlatform())) {
    tokens.push('Control');
  }

  if (definition.altKey || (definition.altKeyOnNonMac && !isPrimaryShortcutMacPlatform())) {
    tokens.push('Alt');
  }

  if (definition.shiftKey) {
    tokens.push('Shift');
  }

  tokens.push(definition.key);
  return tokens.join('+');
}

function syncShortcutDisplayText(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') {
    return;
  }

  const modifierLabel = isPrimaryShortcutMacPlatform() ? 'Command' : 'Control';

  root.querySelectorAll('.shortcut-modifier-label').forEach((element) => {
    element.textContent = modifierLabel;
  });

  root.querySelectorAll('[data-shortcut-action]').forEach((element) => {
    const actionId = String(element.getAttribute('data-shortcut-action') || '').trim();
    if (!actionId) {
      return;
    }

    const format = String(element.getAttribute('data-shortcut-format') || '').trim().toLowerCase();
    element.textContent = format === 'menu'
      ? getShortcutHintText(actionId)
      : getShortcutKeycapText(actionId);
  });
}
/* ──────────────────────────────────────────────────────────────────────────────
 * COLOR SCHEMES
 *
 * Each scheme provides a full light AND dark palette so the light/dark toggle
 * continues to work.  To tweak a scheme, edit the hex values below — every
 * palette key maps directly to a CSS custom property via BOARD_THEME_STYLE_VAR_MAP.
 *
 * Palette keys:
 *   boardBackground  – page / board background
 *   surface          – card / elevated surface
 *   text             – primary text
 *   muted            – secondary / hint text
 *   border           – borders & dividers
 *   accent           – buttons, links, focus rings
 *   accentText       – text rendered ON the accent color
 *   shadow           – subtle drop shadow
 *   shadowCard       – slightly stronger card shadow
 * ────────────────────────────────────────────────────────────────────────── */
const COLOR_SCHEMES = [
  {
    id: 'default',
    name: 'Default',
    light: {
      boardBackground: '#f7f8fa',
      surface:         '#ffffff',
      text:            '#0f172a',
      muted:           '#6b7280',
      border:          '#e6e8ec',
      accent:          '#0b5fff',
      accentText:      '#ffffff',
      shadow:          'rgba(15, 23, 42, .04)',
      shadowCard:      'rgba(15, 23, 42, .06)',
    },
    dark: {
      boardBackground: '#091102',
      surface:         '#12200a',
      text:            '#e8f0e5',
      muted:           '#a0b3a3',
      border:          '#1f2e17',
      accent:          '#6fcf97',
      accentText:      '#07130c',
      shadow:          'rgba(0, 0, 0, 0.45)',
      shadowCard:      'rgba(0, 0, 0, 0.55)',
    },
  },

  /* ── Meadow  ─  palette #EAF7CF · #EBEFBF · #CEB5A7 · #92828D · #ADAABF ─ */
  {
    id: 'lavender',
    name: 'Lavender',
    light: {
      boardBackground: '#f2f5ec',
      surface:         '#fafbf7',
      text:            '#2b2833',
      muted:           '#706878',
      border:          '#dddbd3',
      accent:          '#7b6e8a',
      accentText:      '#ffffff',
      shadow:          'rgba(43, 40, 51, 0.05)',
      shadowCard:      'rgba(43, 40, 51, 0.08)',
    },
    dark: {
      boardBackground: '#1e1b24',
      surface:         '#292631',
      text:            '#e6eed5',
      muted:           '#a29dae',
      border:          '#3a3644',
      accent:          '#c4bdd2',
      accentText:      '#1e1b24',
      shadow:          'rgba(0, 0, 0, 0.40)',
      shadowCard:      'rgba(0, 0, 0, 0.50)',
    },
  },

  /* ── Harvest  ─  palette #F9A03F · #F7D488 · #EAEFB1 · #E9F7CA · #CEB5A7 ─ */
  {
    id: 'harvest',
    name: 'Harvest',
    light: {
      boardBackground: '#f6f2e8',
      surface:         '#fcfaf4',
      text:            '#33280f',
      muted:           '#8a7b62',
      border:          '#e5dece',
      accent:          '#c4850a',
      accentText:      '#ffffff',
      shadow:          'rgba(51, 40, 15, 0.05)',
      shadowCard:      'rgba(51, 40, 15, 0.08)',
    },
    dark: {
      boardBackground: '#1c1709',
      surface:         '#282012',
      text:            '#f0eacd',
      muted:           '#b5a67f',
      border:          '#3b3220',
      accent:          '#f9a03f',
      accentText:      '#1c1709',
      shadow:          'rgba(0, 0, 0, 0.40)',
      shadowCard:      'rgba(0, 0, 0, 0.50)',
    },
  },

  /* ── Olive  ─  palette #606C38 · #283618 · #FEFAE0 · #DDA15E · #BC6C25 ── */
  {
    id: 'olive',
    name: 'Olive',
    light: {
      boardBackground: '#faf6dc',
      surface:         '#fefcee',
      text:            '#283618',
      muted:           '#6b6543',
      border:          '#e4ddb8',
      accent:          '#5d6832',
      accentText:      '#fefae0',
      shadow:          'rgba(40, 54, 24, 0.06)',
      shadowCard:      'rgba(40, 54, 24, 0.09)',
    },
    dark: {
      boardBackground: '#161e0c',
      surface:         '#212a14',
      text:            '#f3efd2',
      muted:           '#a39e72',
      border:          '#303a1f',
      accent:          '#dda15e',
      accentText:      '#161e0c',
      shadow:          'rgba(0, 0, 0, 0.45)',
      shadowCard:      'rgba(0, 0, 0, 0.55)',
    },
  },

  /* ── Evergreen  ─  palette #DAD7CD · #A3B18A · #588157 · #3A5A40 · #344E41 */
  {
    id: 'evergreen',
    name: 'Evergreen',
    light: {
      boardBackground: '#e8e5dc',
      surface:         '#f2f0ea',
      text:            '#1e2f22',
      muted:           '#5c6e5e',
      border:          '#cbc7ba',
      accent:          '#4e7550',
      accentText:      '#ffffff',
      shadow:          'rgba(30, 47, 34, 0.06)',
      shadowCard:      'rgba(30, 47, 34, 0.09)',
    },
    dark: {
      boardBackground: '#1a2620',
      surface:         '#243029',
      text:            '#dad7cd',
      muted:           '#8da18a',
      border:          '#2f3e34',
      accent:          '#a3b18a',
      accentText:      '#1a2620',
      shadow:          'rgba(0, 0, 0, 0.45)',
      shadowCard:      'rgba(0, 0, 0, 0.55)',
    },
  },

  /* ── Rosewood  ─  palette #EDAFB8 · #F7E1D7 · #DEDBD2 · #B0C4B1 · #4A5759 */
  {
    id: 'rosewood',
    name: 'Rosewood',
    light: {
      boardBackground: '#f3ece6',
      surface:         '#faf7f4',
      text:            '#2e3435',
      muted:           '#6d7879',
      border:          '#ddd7cf',
      accent:          '#b5707c',
      accentText:      '#ffffff',
      shadow:          'rgba(46, 52, 53, 0.05)',
      shadowCard:      'rgba(46, 52, 53, 0.08)',
    },
    dark: {
      boardBackground: '#1e2526',
      surface:         '#292f30',
      text:            '#f0e4da',
      muted:           '#97a69a',
      border:          '#383f40',
      accent:          '#edafb8',
      accentText:      '#1e2526',
      shadow:          'rgba(0, 0, 0, 0.40)',
      shadowCard:      'rgba(0, 0, 0, 0.50)',
    },
  },

  /* ── Mid-winter  ─  palette #2F6690 · #3A7CA5 · #D9DCD6 · #16425B · #81C3D7 */
  {
    id: 'mid-winter',
    name: 'Mid-winter',
    light: {
      boardBackground: '#d9dcd6',
      surface:         '#eef3f5',
      text:            '#16425b',
      muted:           '#2f6690',
      border:          '#81c3d7',
      accent:          '#3a7ca5',
      accentText:      '#ffffff',
      shadow:          'rgba(22, 66, 91, 0.07)',
      shadowCard:      'rgba(22, 66, 91, 0.11)',
    },
    dark: {
      boardBackground: '#16425b',
      surface:         '#235775',
      text:            '#d9dcd6',
      muted:           '#81c3d7',
      border:          '#3a7ca5',
      accent:          '#81c3d7',
      accentText:      '#16425b',
      shadow:          'rgba(0, 0, 0, 0.42)',
      shadowCard:      'rgba(0, 0, 0, 0.54)',
    },
  },

  /* ── Cozy Blush  ─  palette #D8E2DC · #FFE5D9 · #FFCAD4 · #F4ACB7 · #9D8189 */
  {
    id: 'cozy-blush',
    name: 'Cozy Blush',
    light: {
      boardBackground: '#ffe5d9',
      surface:         '#d8e2dc',
      text:            '#5e4b52',
      muted:           '#9d8189',
      border:          '#f4acb7',
      accent:          '#f4acb7',
      accentText:      '#4f3c43',
      shadow:          'rgba(94, 75, 82, 0.06)',
      shadowCard:      'rgba(94, 75, 82, 0.10)',
    },
    dark: {
      boardBackground: '#5e4b52',
      surface:         '#7d666e',
      text:            '#ffe5d9',
      muted:           '#d8e2dc',
      border:          '#f4acb7',
      accent:          '#ffcad4',
      accentText:      '#5e4b52',
      shadow:          'rgba(0, 0, 0, 0.42)',
      shadowCard:      'rgba(0, 0, 0, 0.54)',
    },
  },

  /* ── Coffee  ─  inspired by Claude for Mac's warm neutral app chrome */
  {
    id: 'coffee',
    name: 'Coffee',
    light: {
      boardBackground: '#f4f1eb',
      surface:         '#ebe5db',
      text:            '#2f2a24',
      muted:           '#7b7165',
      border:          '#d7d0c4',
      accent:          '#b08a64',
      accentText:      '#fffaf4',
      shadow:          'rgba(47, 42, 36, 0.05)',
      shadowCard:      'rgba(47, 42, 36, 0.09)',
    },
    dark: {
      boardBackground: '#211b17',
      surface:         '#302823',
      text:            '#f1e9dc',
      muted:           '#b8aa96',
      border:          '#4b4037',
      accent:          '#d0ab82',
      accentText:      '#211b17',
      shadow:          'rgba(0, 0, 0, 0.42)',
      shadowCard:      'rgba(0, 0, 0, 0.56)',
    },
  },
  // Additional schemes by Marcus Holtz (@MarcusHoltz), issue #58.
  // Text, metadata and accents are adjusted to 4.5:1 on both canvas and cards.
  {
    id: 'default-dark',
    name: 'Default Dark',
    light: {
      boardBackground: '#F8F8F8',
      surface: '#FFFFFF',
      text: '#3B3B3B',
      muted: '#6c737e',
      border: '#E5E5E5',
      accent: '#005FB8',
      accentText: '#FFFFFF',
      shadow: 'rgba(59, 59, 59, 0.05)',
      shadowCard: 'rgba(59, 59, 59, 0.09)',
    },
    dark: {
      boardBackground: '#1E1E1E',
      surface: '#252526',
      text: '#D4D4D4',
      muted: '#8c8c8c',
      border: '#3C3C3C',
      accent: '#5692ba',
      accentText: '#252525',
      shadow: 'rgba(0, 0, 0, 0.44)',
      shadowCard: 'rgba(0, 0, 0, 0.52)',
    },
  },
  {
    id: 'dark-modern',
    name: 'Dark Modern',
    light: {
      boardBackground: '#F8F8F8',
      surface: '#FFFFFF',
      text: '#3B3B3B',
      muted: '#727272',
      border: '#E5E5E5',
      accent: '#005FB8',
      accentText: '#FFFFFF',
      shadow: 'rgba(59, 59, 59, 0.05)',
      shadowCard: 'rgba(59, 59, 59, 0.09)',
    },
    dark: {
      boardBackground: '#1F1F1F',
      surface: '#181818',
      text: '#CCCCCC',
      muted: '#8B8B8B',
      border: '#2B2B2B',
      accent: '#238bda',
      accentText: '#1f1f1f',
      shadow: 'rgba(0, 0, 0, 0.46)',
      shadowCard: 'rgba(0, 0, 0, 0.54)',
    },
  },
  {
    id: 'dark-plus',
    name: 'Dark Plus',
    light: {
      boardBackground: '#ffffff',
      surface: '#f3f3f3',
      text: '#1f1f1f',
      muted: '#6b6b6b',
      border: '#d6d6d6',
      accent: '#0066b8',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.05)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#1e1e1e',
      surface: '#252526',
      text: '#d4d4d4',
      muted: '#8c8c8c',
      border: '#3e3e42',
      accent: '#569cd6',
      accentText: '#2f2f2f',
      shadow: 'rgba(0,0,0,0.45)',
      shadowCard: 'rgba(0,0,0,0.55)',
    },
  },
  {
    id: 'charcoal',
    name: 'Charcoal',
    light: {
      boardBackground: '#f7f7f7',
      surface: '#ffffff',
      text: '#292929',
      muted: '#717171',
      border: '#dddddd',
      accent: '#555555',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#242424',
      surface: '#2d2d2d',
      text: '#dddddd',
      muted: '#949494',
      border: '#444444',
      accent: '#aaaaaa',
      accentText: '#242424',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    light: {
      boardBackground: '#f5f5f5',
      surface: '#ffffff',
      text: '#262626',
      muted: '#707070',
      border: '#d5d5d5',
      accent: '#525252',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#202020',
      surface: '#2a2a2a',
      text: '#dddddd',
      muted: '#919191',
      border: '#404040',
      accent: '#b8b8b8',
      accentText: '#202020',
      shadow: 'rgba(0,0,0,0.46)',
      shadowCard: 'rgba(0,0,0,0.56)',
    },
  },
  {
    id: 'slate',
    name: 'Slate',
    light: {
      boardBackground: '#f5f6f7',
      surface: '#ffffff',
      text: '#27313a',
      muted: '#67727c',
      border: '#d9dde1',
      accent: '#526b7a',
      accentText: '#ffffff',
      shadow: 'rgba(39,49,58,0.04)',
      shadowCard: 'rgba(39,49,58,0.08)',
    },
    dark: {
      boardBackground: '#252a2e',
      surface: '#30363b',
      text: '#d8dee3',
      muted: '#959ea7',
      border: '#424a50',
      accent: '#9bb1bd',
      accentText: '#252a2e',
      shadow: 'rgba(0,0,0,0.43)',
      shadowCard: 'rgba(0,0,0,0.53)',
    },
  },
  {
    id: 'slate-blue',
    name: 'Slate Blue',
    light: {
      boardBackground: '#f5f6f8',
      surface: '#ffffff',
      text: '#28313d',
      muted: '#677184',
      border: '#d9dde4',
      accent: '#526d91',
      accentText: '#ffffff',
      shadow: 'rgba(40,49,61,0.04)',
      shadowCard: 'rgba(40,49,61,0.08)',
    },
    dark: {
      boardBackground: '#20252d',
      surface: '#292f39',
      text: '#d9dee7',
      muted: '#8c96a5',
      border: '#3d4552',
      accent: '#91a9c7',
      accentText: '#20252d',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'true-black',
    name: 'True Black',
    light: {
      boardBackground: '#ffffff',
      surface: '#f5f5f5',
      text: '#181818',
      muted: '#707070',
      border: '#d8d8d8',
      accent: '#444444',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#000000',
      surface: '#101010',
      text: '#e6e6e6',
      muted: '#858585',
      border: '#292929',
      accent: '#b8b8b8',
      accentText: '#000000',
      shadow: 'rgba(0,0,0,0.55)',
      shadowCard: 'rgba(0,0,0,0.65)',
    },
  },
  {
    id: 'one-dark',
    name: 'One Dark',
    light: {
      boardBackground: '#FAFAFA',
      surface: '#FFFFFF',
      text: '#383A42',
      muted: '#737378',
      border: '#ECECEC',
      accent: '#3b6edd',
      accentText: '#FFFFFF',
      shadow: 'rgba(56, 58, 66, 0.05)',
      shadowCard: 'rgba(56, 58, 66, 0.09)',
    },
    dark: {
      boardBackground: '#282C34',
      surface: '#21252B',
      text: '#ABB2BF',
      muted: '#8e939c',
      border: '#3A3F4B',
      accent: '#61AFEF',
      accentText: '#21252B',
      shadow: 'rgba(0, 0, 0, 0.44)',
      shadowCard: 'rgba(0, 0, 0, 0.52)',
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    light: {
      boardBackground: '#ECEFF4',
      surface: '#FFFFFF',
      text: '#2E3440',
      muted: '#636d82',
      border: '#D8DEE9',
      accent: '#516f93',
      accentText: '#FFFFFF',
      shadow: 'rgba(46, 52, 64, 0.05)',
      shadowCard: 'rgba(46, 52, 64, 0.09)',
    },
    dark: {
      boardBackground: '#2E3440',
      surface: '#3B4252',
      text: '#D8DEE9',
      muted: '#a5aebf',
      border: '#434C5E',
      accent: '#88C0D0',
      accentText: '#2E3440',
      shadow: 'rgba(0, 0, 0, 0.44)',
      shadowCard: 'rgba(0, 0, 0, 0.52)',
    },
  },
  {
    id: 'nord-polar',
    name: 'Nord Polar Night',
    light: {
      boardBackground: '#eceff4',
      surface: '#e5e9f0',
      text: '#2e3440',
      muted: '#5f697b',
      border: '#d8dee9',
      accent: '#4e6b8f',
      accentText: '#ffffff',
      shadow: 'rgba(46,52,64,0.04)',
      shadowCard: 'rgba(46,52,64,0.08)',
    },
    dark: {
      boardBackground: '#242933',
      surface: '#2e3440',
      text: '#d8dee9',
      muted: '#929cac',
      border: '#3b4252',
      accent: '#81a1c1',
      accentText: '#242933',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    light: {
      boardBackground: '#E1E2E7',
      surface: '#F0F1F7',
      text: '#3760BF',
      muted: '#546298',
      border: '#C4C8DA',
      accent: '#2564b9',
      accentText: '#FFFFFF',
      shadow: 'rgba(55, 96, 191, 0.05)',
      shadowCard: 'rgba(55, 96, 191, 0.09)',
    },
    dark: {
      boardBackground: '#1A1B26',
      surface: '#24283B',
      text: '#A9B1D6',
      muted: '#888eac',
      border: '#292E42',
      accent: '#7AA2F7',
      accentText: '#1A1B26',
      shadow: 'rgba(0, 0, 0, 0.46)',
      shadowCard: 'rgba(0, 0, 0, 0.54)',
    },
  },
  {
    id: 'tokyo-storm',
    name: 'Tokyo Night Storm',
    light: {
      boardBackground: '#f7f7fb',
      surface: '#eef0f6',
      text: '#343b58',
      muted: '#676c85',
      border: '#d7d9e3',
      accent: '#34548a',
      accentText: '#ffffff',
      shadow: 'rgba(52,59,88,0.04)',
      shadowCard: 'rgba(52,59,88,0.08)',
    },
    dark: {
      boardBackground: '#24283b',
      surface: '#1f2335',
      text: '#a9b1d6',
      muted: '#858eb1',
      border: '#292e42',
      accent: '#7aa2f7',
      accentText: '#24283b',
      shadow: 'rgba(0,0,0,0.43)',
      shadowCard: 'rgba(0,0,0,0.53)',
    },
  },
  {
    id: 'night-owl',
    name: 'Night Owl',
    light: {
      boardBackground: '#fbfbfb',
      surface: '#ffffff',
      text: '#403f53',
      muted: '#66777e',
      border: '#e0e0e0',
      accent: '#4571ce',
      accentText: '#ffffff',
      shadow: 'rgba(64,63,83,0.05)',
      shadowCard: 'rgba(64,63,83,0.09)',
    },
    dark: {
      boardBackground: '#011627',
      surface: '#0b2942',
      text: '#d6deeb',
      muted: '#809191',
      border: '#1d3b53',
      accent: '#82aaff',
      accentText: '#011627',
      shadow: 'rgba(0,0,0,0.46)',
      shadowCard: 'rgba(0,0,0,0.56)',
    },
  },
  {
    id: 'everforest',
    name: 'Everforest',
    light: {
      boardBackground: '#fdf6e3',
      surface: '#f4f0d9',
      text: '#5c6a72',
      muted: '#676f66',
      border: '#e0dcc7',
      accent: '#667401',
      accentText: '#fdf6e3',
      shadow: 'rgba(92,106,114,0.05)',
      shadowCard: 'rgba(92,106,114,0.09)',
    },
    dark: {
      boardBackground: '#2d353b',
      surface: '#343f44',
      text: '#d3c6aa',
      muted: '#9faaa2',
      border: '#4f585e',
      accent: '#a7c080',
      accentText: '#2d353b',
      shadow: 'rgba(0,0,0,0.42)',
      shadowCard: 'rgba(0,0,0,0.52)',
    },
  },
  {
    id: 'zenburn',
    name: 'Zenburn',
    light: {
      boardBackground: '#f5f3ea',
      surface: '#fbfaf4',
      text: '#3f3f3f',
      muted: '#5e755e',
      border: '#e0ddd0',
      accent: '#4a7777',
      accentText: '#ffffff',
      shadow: 'rgba(63,63,63,0.05)',
      shadowCard: 'rgba(63,63,63,0.09)',
    },
    dark: {
      boardBackground: '#3f3f3f',
      surface: '#4f4f4f',
      text: '#dcdccc',
      muted: '#b2c6b2',
      border: '#5f5f5f',
      accent: '#8cd0d3',
      accentText: '#1f1f1f',
      shadow: 'rgba(0,0,0,0.42)',
      shadowCard: 'rgba(0,0,0,0.52)',
    },
  },
  {
    id: 'monokai-muted',
    name: 'Monokai Muted',
    light: {
      boardBackground: '#fafafa',
      surface: '#f1f1f0',
      text: '#272822',
      muted: '#726e5c',
      border: '#d6d5cc',
      accent: '#497575',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#272822',
      surface: '#2f302a',
      text: '#f8f8f2',
      muted: '#a6a58c',
      border: '#494a42',
      accent: '#a6c8a8',
      accentText: '#272822',
      shadow: 'rgba(0,0,0,0.42)',
      shadowCard: 'rgba(0,0,0,0.52)',
    },
  },
  {
    id: 'material-dark',
    name: 'Material Dark',
    light: {
      boardBackground: '#fafafa',
      surface: '#f0f0f0',
      text: '#212121',
      muted: '#6d6d6d',
      border: '#dddddd',
      accent: '#1565c0',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#263238',
      surface: '#2f3b40',
      text: '#eeffff',
      muted: '#91a5ae',
      border: '#455a64',
      accent: '#80cbc4',
      accentText: '#263238',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'material-palenight',
    name: 'Material Palenight',
    light: {
      boardBackground: '#fafafa',
      surface: '#f2f2f5',
      text: '#3a3d4a',
      muted: '#6b6e7b',
      border: '#d9dae0',
      accent: '#4b62e4',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#292d3e',
      surface: '#303447',
      text: '#babed8',
      muted: '#989cae',
      border: '#41465d',
      accent: '#82aaff',
      accentText: '#292d3e',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'gruvbox',
    name: 'Gruvbox',
    light: {
      boardBackground: '#fbf1c7',
      surface: '#f2e5bc',
      text: '#3c3836',
      muted: '#70655b',
      border: '#d5c4a1',
      accent: '#076678',
      accentText: '#ffffff',
      shadow: 'rgba(60,56,54,0.04)',
      shadowCard: 'rgba(60,56,54,0.08)',
    },
    dark: {
      boardBackground: '#282828',
      surface: '#32302f',
      text: '#ebdbb2',
      muted: '#a89984',
      border: '#504945',
      accent: '#83a598',
      accentText: '#282828',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'gruvbox-dark',
    name: 'Gruvbox Dark',
    light: {
      boardBackground: '#FBF1C7',
      surface: '#F2E5BC',
      text: '#3C3836',
      muted: '#70655b',
      border: '#D5C4A1',
      accent: '#076678',
      accentText: '#FBF1C7',
      shadow: 'rgba(60, 56, 54, 0.05)',
      shadowCard: 'rgba(60, 56, 54, 0.09)',
    },
    dark: {
      boardBackground: '#282828',
      surface: '#3C3836',
      text: '#EBDBB2',
      muted: '#aba094',
      border: '#504945',
      accent: '#88a99c',
      accentText: '#282828',
      shadow: 'rgba(0, 0, 0, 0.44)',
      shadowCard: 'rgba(0, 0, 0, 0.52)',
    },
  },
  {
    id: 'gruvbox-soft',
    name: 'Gruvbox Soft',
    light: {
      boardBackground: '#f9f5d7',
      surface: '#f2e5bc',
      text: '#504945',
      muted: '#70655b',
      border: '#d5c4a1',
      accent: '#3a6f72',
      accentText: '#ffffff',
      shadow: 'rgba(60,56,54,0.04)',
      shadowCard: 'rgba(60,56,54,0.08)',
    },
    dark: {
      boardBackground: '#32302f',
      surface: '#3c3836',
      text: '#ebdbb2',
      muted: '#aea08c',
      border: '#504945',
      accent: '#88a99c',
      accentText: '#32302f',
      shadow: 'rgba(0,0,0,0.40)',
      shadowCard: 'rgba(0,0,0,0.50)',
    },
  },
  {
    id: 'iceberg',
    name: 'Iceberg',
    light: {
      boardBackground: '#e8e9ec',
      surface: '#f4f4f6',
      text: '#33374c',
      muted: '#64687c',
      border: '#d2d4de',
      accent: '#2d539e',
      accentText: '#ffffff',
      shadow: 'rgba(51,55,76,0.05)',
      shadowCard: 'rgba(51,55,76,0.09)',
    },
    dark: {
      boardBackground: '#161821',
      surface: '#1e2132',
      text: '#c6c8d1',
      muted: '#83889c',
      border: '#272c42',
      accent: '#84a0c6',
      accentText: '#161821',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'github-dark',
    name: 'GitHub Dark',
    light: {
      boardBackground: '#FFFFFF',
      surface: '#F6F8FA',
      text: '#24292F',
      muted: '#57606A',
      border: '#D0D7DE',
      accent: '#0969DA',
      accentText: '#FFFFFF',
      shadow: 'rgba(36, 41, 47, 0.05)',
      shadowCard: 'rgba(36, 41, 47, 0.09)',
    },
    dark: {
      boardBackground: '#0D1117',
      surface: '#161B22',
      text: '#C9D1D9',
      muted: '#8B949E',
      border: '#30363D',
      accent: '#58A6FF',
      accentText: '#0D1117',
      shadow: 'rgba(0, 0, 0, 0.46)',
      shadowCard: 'rgba(0, 0, 0, 0.54)',
    },
  },
  {
    id: 'github-dimmed',
    name: 'GitHub Dimmed',
    light: {
      boardBackground: '#ffffff',
      surface: '#f6f8fa',
      text: '#24292f',
      muted: '#57606a',
      border: '#d0d7de',
      accent: '#0969da',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#22272e',
      surface: '#2d333b',
      text: '#adbac7',
      muted: '#909ba5',
      border: '#444c56',
      accent: '#6cb6ff',
      accentText: '#22272e',
      shadow: 'rgba(0,0,0,0.40)',
      shadowCard: 'rgba(0,0,0,0.50)',
    },
  },
  {
    id: 'github-high-contrast',
    name: 'GitHub High Contrast',
    light: {
      boardBackground: '#ffffff',
      surface: '#f6f8fa',
      text: '#1f2328',
      muted: '#57606a',
      border: '#afb8c1',
      accent: '#0969da',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.05)',
      shadowCard: 'rgba(0,0,0,0.09)',
    },
    dark: {
      boardBackground: '#0a0c10',
      surface: '#14171c',
      text: '#f0f3f6',
      muted: '#9198a1',
      border: '#434a54',
      accent: '#6cb6ff',
      accentText: '#0a0c10',
      shadow: 'rgba(0,0,0,0.48)',
      shadowCard: 'rgba(0,0,0,0.58)',
    },
  },
  {
    id: 'solarized',
    name: 'Solarized',
    light: {
      boardBackground: '#fdf6e3',
      surface: '#eee8d5',
      text: '#576c73',
      muted: '#5f6b6c',
      border: '#d8d2bd',
      accent: '#1e6da5',
      accentText: '#ffffff',
      shadow: 'rgba(88,110,117,0.04)',
      shadowCard: 'rgba(88,110,117,0.08)',
    },
    dark: {
      boardBackground: '#002b36',
      surface: '#073642',
      text: '#8b9b9d',
      muted: '#8a9ba1',
      border: '#174956',
      accent: '#39a89f',
      accentText: '#002b36',
      shadow: 'rgba(0,0,0,0.42)',
      shadowCard: 'rgba(0,0,0,0.52)',
    },
  },
  {
    id: 'solarized-dark',
    name: 'Solarized Dark',
    light: {
      boardBackground: '#FDF6E3',
      surface: '#FFFBF0',
      text: '#60747c',
      muted: '#697373',
      border: '#EEE8D5',
      accent: '#2076b3',
      accentText: '#FDF6E3',
      shadow: 'rgba(101, 123, 131, 0.05)',
      shadowCard: 'rgba(101, 123, 131, 0.09)',
    },
    dark: {
      boardBackground: '#002B36',
      surface: '#073642',
      text: '#8b9b9d',
      muted: '#8b9b9f',
      border: '#0E4C5B',
      accent: '#4b9fda',
      accentText: '#32312d',
      shadow: 'rgba(0, 0, 0, 0.45)',
      shadowCard: 'rgba(0, 0, 0, 0.53)',
    },
  },
  {
    id: 'solarized-black',
    name: 'Solarized Black',
    light: {
      boardBackground: '#fdf6e3',
      surface: '#eee8d5',
      text: '#576c73',
      muted: '#5f6b6c',
      border: '#d8d2bd',
      accent: '#1e6da5',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#001f26',
      surface: '#002b36',
      text: '#93a1a1',
      muted: '#7d9096',
      border: '#123f49',
      accent: '#2aa198',
      accentText: '#001f26',
      shadow: 'rgba(0,0,0,0.50)',
      shadowCard: 'rgba(0,0,0,0.58)',
    },
  },
  {
    id: 'papercolor',
    name: 'PaperColor',
    light: {
      boardBackground: '#eeeeee',
      surface: '#ffffff',
      text: '#444444',
      muted: '#6c6c6c',
      border: '#d0d0d0',
      accent: '#005faf',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#1c1c1c',
      surface: '#262626',
      text: '#d0d0d0',
      muted: '#8c8c8c',
      border: '#444444',
      accent: '#5fafd7',
      accentText: '#1c1c1c',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    light: {
      boardBackground: '#eff1f5',
      surface: '#e6e9ef',
      text: '#4c4f69',
      muted: '#666879',
      border: '#ccd0da',
      accent: '#1c5fe5',
      accentText: '#ffffff',
      shadow: 'rgba(76,79,105,0.04)',
      shadowCard: 'rgba(76,79,105,0.08)',
    },
    dark: {
      boardBackground: '#1e1e2e',
      surface: '#181825',
      text: '#cdd6f4',
      muted: '#9399b2',
      border: '#313244',
      accent: '#89b4fa',
      accentText: '#1e1e2e',
      shadow: 'rgba(0,0,0,0.45)',
      shadowCard: 'rgba(0,0,0,0.55)',
    },
  },
  {
    id: 'catppuccin-macchiato',
    name: 'Catppuccin Macchiato',
    light: {
      boardBackground: '#eff1f5',
      surface: '#e6e9ef',
      text: '#4c4f69',
      muted: '#666879',
      border: '#ccd0da',
      accent: '#1c5fe5',
      accentText: '#ffffff',
      shadow: 'rgba(76,79,105,0.04)',
      shadowCard: 'rgba(76,79,105,0.08)',
    },
    dark: {
      boardBackground: '#24273a',
      surface: '#1f2335',
      text: '#cad3f5',
      muted: '#9297b7',
      border: '#363a4f',
      accent: '#8aadf4',
      accentText: '#24273a',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'rose-pine',
    name: 'Rosé Pine',
    light: {
      boardBackground: '#FAF4ED',
      surface: '#FFFAF3',
      text: '#575279',
      muted: '#716d89',
      border: '#F2E9E1',
      accent: '#7b6991',
      accentText: '#FFFAF3',
      shadow: 'rgba(87, 82, 121, 0.05)',
      shadowCard: 'rgba(87, 82, 121, 0.09)',
    },
    dark: {
      boardBackground: '#191724',
      surface: '#1F1D2E',
      text: '#E0DEF4',
      muted: '#87839a',
      border: '#26233A',
      accent: '#C4A7E7',
      accentText: '#191724',
      shadow: 'rgba(0, 0, 0, 0.46)',
      shadowCard: 'rgba(0, 0, 0, 0.54)',
    },
  },
  {
    id: 'ayu-mirage',
    name: 'Ayu Mirage',
    light: {
      boardBackground: '#fafafa',
      surface: '#f0f0f0',
      text: '#5c6166',
      muted: '#696e75',
      border: '#d9d9d9',
      accent: '#417582',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#1f2430',
      surface: '#242936',
      text: '#cbccc6',
      muted: '#87909f',
      border: '#343b4c',
      accent: '#95c9d5',
      accentText: '#1f2430',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'dracula-muted',
    name: 'Dracula Muted',
    light: {
      boardBackground: '#fafafa',
      surface: '#f1f1f5',
      text: '#282a36',
      muted: '#6c6d79',
      border: '#d8d9e0',
      accent: '#5d6d9c',
      accentText: '#ffffff',
      shadow: 'rgba(40,42,54,0.04)',
      shadowCard: 'rgba(40,42,54,0.08)',
    },
    dark: {
      boardBackground: '#282a36',
      surface: '#30323f',
      text: '#f8f8f2',
      muted: '#9a9ca8',
      border: '#44475a',
      accent: '#bdc9ef',
      accentText: '#282a36',
      shadow: 'rgba(0,0,0,0.45)',
      shadowCard: 'rgba(0,0,0,0.55)',
    },
  },
  {
    id: 'flexoki-dark',
    name: 'Flexoki Dark',
    light: {
      boardBackground: '#FFFCF0',
      surface: '#F2F0E5',
      text: '#100F0C',
      muted: '#6e6d68',
      border: '#E6E2CC',
      accent: '#205EA6',
      accentText: '#FFFCF0',
      shadow: 'rgba(16, 15, 12, 0.05)',
      shadowCard: 'rgba(16, 15, 12, 0.09)',
    },
    dark: {
      boardBackground: '#100F0C',
      surface: '#1C1B1A',
      text: '#CECDC3',
      muted: '#878580',
      border: '#282726',
      accent: '#DA702C',
      accentText: '#100F0C',
      shadow: 'rgba(0, 0, 0, 0.46)',
      shadowCard: 'rgba(0, 0, 0, 0.54)',
    },
  },
  {
    id: 'carbon',
    name: 'Carbon',
    light: {
      boardBackground: '#ffffff',
      surface: '#f4f4f4',
      text: '#161616',
      muted: '#6f6f6f',
      border: '#c6c6c6',
      accent: '#0f62fe',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#161616',
      surface: '#262626',
      text: '#f4f4f4',
      muted: '#a8a8a8',
      border: '#525252',
      accent: '#78a9ff',
      accentText: '#161616',
      shadow: 'rgba(0,0,0,0.46)',
      shadowCard: 'rgba(0,0,0,0.56)',
    },
  },
  {
    id: 'carbon-gray',
    name: 'Carbon Gray',
    light: {
      boardBackground: '#f4f4f4',
      surface: '#ffffff',
      text: '#161616',
      muted: '#6f6f6f',
      border: '#c6c6c6',
      accent: '#525252',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#262626',
      surface: '#333333',
      text: '#f4f4f4',
      muted: '#a8a8a8',
      border: '#525252',
      accent: '#c6c6c6',
      accentText: '#161616',
      shadow: 'rgba(0,0,0,0.42)',
      shadowCard: 'rgba(0,0,0,0.52)',
    },
  },
  {
    id: 'editor-neutral',
    name: 'Editor Neutral',
    light: {
      boardBackground: '#ffffff',
      surface: '#f7f7f7',
      text: '#242424',
      muted: '#717171',
      border: '#dddddd',
      accent: '#48769d',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.07)',
    },
    dark: {
      boardBackground: '#202124',
      surface: '#292a2d',
      text: '#e8eaed',
      muted: '#9aa0a6',
      border: '#3c4043',
      accent: '#8ab4f8',
      accentText: '#202124',
      shadow: 'rgba(0,0,0,0.45)',
      shadowCard: 'rgba(0,0,0,0.52)',
    },
  },
  {
    id: 'kanagawa',
    name: 'Kanagawa',
    light: {
      boardBackground: '#f7f2e3',
      surface: '#eee6cc',
      text: '#545464',
      muted: '#686761',
      border: '#e5ddb0',
      accent: '#4c6799',
      accentText: '#f7f2e3',
      shadow: 'rgba(84,84,100,0.05)',
      shadowCard: 'rgba(84,84,100,0.09)',
    },
    dark: {
      boardBackground: '#1f1f28',
      surface: '#2a2a37',
      text: '#dcd7ba',
      muted: '#92928b',
      border: '#54546d',
      accent: '#7e9cd8',
      accentText: '#1f1f28',
      shadow: 'rgba(0,0,0,0.44)',
      shadowCard: 'rgba(0,0,0,0.54)',
    },
  },
  {
    id: 'base16-default-dark',
    name: 'Base16 Default Dark',
    light: {
      boardBackground: '#f5f5f5',
      surface: '#ffffff',
      text: '#202020',
      muted: '#707070',
      border: '#e0e0e0',
      accent: '#4f7687',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#151515',
      surface: '#202020',
      text: '#d0d0d0',
      muted: '#878787',
      border: '#303030',
      accent: '#6a9fb5',
      accentText: '#151515',
      shadow: 'rgba(0,0,0,0.46)',
      shadowCard: 'rgba(0,0,0,0.56)',
    },
  },
  {
    id: 'almost-black',
    name: 'Almost Black',
    light: {
      boardBackground: '#ffffff',
      surface: '#f5f5f5',
      text: '#202020',
      muted: '#707070',
      border: '#d8d8d8',
      accent: '#505050',
      accentText: '#ffffff',
      shadow: 'rgba(0,0,0,0.04)',
      shadowCard: 'rgba(0,0,0,0.08)',
    },
    dark: {
      boardBackground: '#121212',
      surface: '#1c1c1c',
      text: '#e0e0e0',
      muted: '#888888',
      border: '#333333',
      accent: '#b0b0b0',
      accentText: '#121212',
      shadow: 'rgba(0,0,0,0.50)',
      shadowCard: 'rgba(0,0,0,0.60)',
    },
  },
];

function getColorSchemeById(id) {
  return COLOR_SCHEMES.find((scheme) => scheme.id === id) || null;
}

function getDefaultColorScheme() {
  return COLOR_SCHEMES[0];
}

const DEFAULT_BOARD_NOTIFICATION_SETTINGS = Object.freeze({
  enabled: false,
  time: '09:00',
});
const DEFAULT_BOARD_TOOLTIPS_ENABLED = true;
const BOARD_IMPORT_TEST_OVERRIDE_KEY = '__signboardImportOverrides';

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeHexColor(value, fallback = '') {
  const source = String(value || '').trim().toLowerCase();
  if (!source) {
    return fallback;
  }

  if (/^#?[a-f0-9]{3}$/.test(source)) {
    const compact = source.replace('#', '');
    return `#${compact[0]}${compact[0]}${compact[1]}${compact[1]}${compact[2]}${compact[2]}`;
  }

  if (/^#?[a-f0-9]{6}$/.test(source)) {
    return source.startsWith('#') ? source : `#${source}`;
  }

  return fallback;
}

function hexToRgb(hexColor) {
  const normalized = normalizeHexColor(hexColor, '');
  if (!normalized) {
    return null;
  }

  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

function rgbToHex(r, g, b) {
  const toHex = (value) => clampNumber(Math.round(value), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function mixHexColors(firstColor, secondColor, secondWeight = 0.5) {
  const first = hexToRgb(firstColor);
  const second = hexToRgb(secondColor);
  if (!first || !second) {
    return normalizeHexColor(firstColor, normalizeHexColor(secondColor, '#000000'));
  }

  const weight = clampNumber(Number(secondWeight), 0, 1);
  const firstWeight = 1 - weight;
  return rgbToHex(
    first.r * firstWeight + second.r * weight,
    first.g * firstWeight + second.g * weight,
    first.b * firstWeight + second.b * weight,
  );
}

function rgbToHsl(red, green, blue) {
  const r = clampNumber(Number(red) / 255, 0, 1);
  const g = clampNumber(Number(green) / 255, 0, 1);
  const b = clampNumber(Number(blue) / 255, 0, 1);

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;

  let hue = 0;
  let saturation = 0;

  if (delta !== 0) {
    saturation = delta / (1 - Math.abs((2 * lightness) - 1));
    switch (max) {
      case r:
        hue = ((g - b) / delta) % 6;
        break;
      case g:
        hue = ((b - r) / delta) + 2;
        break;
      default:
        hue = ((r - g) / delta) + 4;
        break;
    }
    hue *= 60;
    if (hue < 0) {
      hue += 360;
    }
  }

  return { h: hue, s: saturation * 100, l: lightness * 100 };
}

function hslToRgb(hue, saturation, lightness) {
  const h = (((Number(hue) % 360) + 360) % 360) / 360;
  const s = clampNumber(Number(saturation) / 100, 0, 1);
  const l = clampNumber(Number(lightness) / 100, 0, 1);

  if (s === 0) {
    const channel = Math.round(l * 255);
    return { r: channel, g: channel, b: channel };
  }

  const q = l < 0.5 ? l * (1 + s) : l + s - (l * s);
  const p = (2 * l) - q;

  const toChannel = (t) => {
    let normalized = t;
    if (normalized < 0) normalized += 1;
    if (normalized > 1) normalized -= 1;
    if (normalized < (1 / 6)) return p + (q - p) * 6 * normalized;
    if (normalized < (1 / 2)) return q;
    if (normalized < (2 / 3)) return p + (q - p) * ((2 / 3) - normalized) * 6;
    return p;
  };

  return {
    r: Math.round(toChannel(h + (1 / 3)) * 255),
    g: Math.round(toChannel(h) * 255),
    b: Math.round(toChannel(h - (1 / 3)) * 255),
  };
}

function toLinearChannel(channel) {
  const normalized = clampNumber(Number(channel) / 255, 0, 1);
  if (normalized <= 0.03928) {
    return normalized / 12.92;
  }

  return ((normalized + 0.055) / 1.055) ** 2.4;
}

function getRelativeLuminance(hexColor) {
  const rgb = hexToRgb(hexColor);
  if (!rgb) {
    return 0;
  }

  return (
    (0.2126 * toLinearChannel(rgb.r)) +
    (0.7152 * toLinearChannel(rgb.g)) +
    (0.0722 * toLinearChannel(rgb.b))
  );
}

function getContrastRatio(firstColor, secondColor) {
  const firstLuminance = getRelativeLuminance(firstColor);
  const secondLuminance = getRelativeLuminance(secondColor);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function ensureMinContrast(color, backgroundColor, minimumRatio) {
  let nextColor = normalizeHexColor(color, '#000000');
  const background = normalizeHexColor(backgroundColor, '#ffffff');
  const minRatio = Number(minimumRatio) || 4.5;

  if (getContrastRatio(nextColor, background) >= minRatio) {
    return { color: nextColor, adjusted: false };
  }

  const backgroundLuminance = getRelativeLuminance(background);
  const adjustmentTargets = backgroundLuminance < 0.5 ? ['#ffffff', '#000000'] : ['#000000', '#ffffff'];
  const seedColor = nextColor;

  for (const targetColor of adjustmentTargets) {
    for (let step = 1; step <= 30; step += 1) {
      const candidate = mixHexColors(seedColor, targetColor, step / 30);
      if (getContrastRatio(candidate, background) >= minRatio) {
        return { color: candidate, adjusted: true };
      }
    }
  }

  const fallback = getContrastRatio('#ffffff', background) >= getContrastRatio('#000000', background)
    ? '#ffffff'
    : '#000000';
  return { color: fallback, adjusted: true };
}

function chooseReadableTextColor(backgroundColor) {
  const candidates = ['#0f172a', '#f8fafc', '#000000', '#ffffff'];
  let best = candidates[0];
  let bestRatio = 0;

  for (const candidate of candidates) {
    const ratio = getContrastRatio(candidate, backgroundColor);
    if (ratio > bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
  }

  const adjusted = ensureMinContrast(best, backgroundColor, 4.5);
  return {
    color: adjusted.color,
    adjusted: adjusted.adjusted || bestRatio < 4.5,
    ratio: getContrastRatio(adjusted.color, backgroundColor),
  };
}

function chooseReadableTextColorAcross(backgroundColors, minimumRatio = 4.5) {
  const backgrounds = Array.isArray(backgroundColors) ? backgroundColors.filter(Boolean) : [];
  const candidates = ['#0f172a', '#111827', '#f8fafc', '#e5e7eb', '#000000', '#ffffff'];
  let bestColor = candidates[0];
  let bestWorstRatio = -1;
  let bestAverageRatio = -1;

  for (const candidate of candidates) {
    const ratios = backgrounds.map((background) => getContrastRatio(candidate, background));
    const worstRatio = ratios.length > 0 ? Math.min(...ratios) : 0;
    const averageRatio = ratios.length > 0
      ? ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length
      : 0;

    if (
      worstRatio > bestWorstRatio ||
      (worstRatio === bestWorstRatio && averageRatio > bestAverageRatio)
    ) {
      bestColor = candidate;
      bestWorstRatio = worstRatio;
      bestAverageRatio = averageRatio;
    }
  }

  const firstBackground = backgrounds[0] || '#ffffff';
  const adjusted = ensureMinContrast(bestColor, firstBackground, minimumRatio);
  return {
    color: adjusted.color,
    adjusted: adjusted.adjusted || bestWorstRatio < minimumRatio,
  };
}

function deriveAccentColor(backgroundColor, themeMode, isBackgroundDark) {
  const backgroundRgb = hexToRgb(backgroundColor);
  if (!backgroundRgb) {
    return DEFAULT_BOARD_THEME_PALETTES[themeMode].accent;
  }

  const backgroundHsl = rgbToHsl(backgroundRgb.r, backgroundRgb.g, backgroundRgb.b);
  const hueShift = themeMode === 'dark' ? 118 : 148;
  const accentHue = (backgroundHsl.h + hueShift) % 360;
  const accentSaturation = clampNumber(Math.max(backgroundHsl.s + 16, 58), 52, 85);
  const accentLightness = isBackgroundDark ? 62 : 44;

  const rgb = hslToRgb(accentHue, accentSaturation, accentLightness);
  return rgbToHex(rgb.r, rgb.g, rgb.b);
}

function deriveThemePalette(themeMode, backgroundColor) {
  const defaults = DEFAULT_BOARD_THEME_PALETTES[themeMode] || DEFAULT_BOARD_THEME_PALETTES.light;
  const boardBackground = normalizeHexColor(backgroundColor, defaults.boardBackground);
  const backgroundLuminance = getRelativeLuminance(boardBackground);
  const isBackgroundDark = backgroundLuminance < 0.42;
  let adjustedForReadability = false;

  const surface = isBackgroundDark
    ? mixHexColors(boardBackground, '#ffffff', 0.1)
    : mixHexColors(boardBackground, '#ffffff', 0.74);

  const textSelection = chooseReadableTextColorAcross([surface, boardBackground], 4.5);
  let text = textSelection.color;
  adjustedForReadability = adjustedForReadability || textSelection.adjusted;

  const surfaceTextAdjustment = ensureMinContrast(text, surface, 4.5);
  text = surfaceTextAdjustment.color;
  adjustedForReadability = adjustedForReadability || surfaceTextAdjustment.adjusted;

  const borderBase = isBackgroundDark
    ? mixHexColors(boardBackground, '#ffffff', 0.2)
    : mixHexColors(boardBackground, '#000000', 0.12);
  const borderAdjustment = ensureMinContrast(borderBase, boardBackground, 1.35);
  const border = borderAdjustment.color;
  adjustedForReadability = adjustedForReadability || borderAdjustment.adjusted;

  let muted = mixHexColors(text, surface, 0.42);
  const mutedAdjustment = ensureMinContrast(muted, surface, 3.05);
  muted = mutedAdjustment.color;
  adjustedForReadability = adjustedForReadability || mutedAdjustment.adjusted;

  const accentBase = deriveAccentColor(boardBackground, themeMode, isBackgroundDark);
  const accentAdjustment = ensureMinContrast(accentBase, boardBackground, 2.7);
  const accent = accentAdjustment.color;
  adjustedForReadability = adjustedForReadability || accentAdjustment.adjusted;

  const accentText = chooseReadableTextColor(accent).color;

  return {
    boardBackground,
    surface,
    text,
    muted,
    border,
    accent,
    accentText,
    shadow: defaults.shadow,
    shadowCard: defaults.shadowCard,
    adjustedForReadability,
    textContrastRatio: getContrastRatio(text, surface),
  };
}

function getBoardThemePaletteFromSettings(boardSettings = {}, themeMode = 'light') {
  const source = boardSettings && typeof boardSettings === 'object' ? boardSettings : {};
  const mode = themeMode === 'dark' ? 'dark' : 'light';
  const savedScheme = typeof source.colorScheme === 'string' ? getColorSchemeById(source.colorScheme) : null;
  if (savedScheme && savedScheme[mode]) {
    return { ...savedScheme[mode] };
  }

  const normalizedOverrides = normalizeThemeOverrides(source.themeOverrides);
  const modeOverrides = normalizedOverrides[mode] || {};
  const background = hasThemeModeOverride(modeOverrides)
    ? modeOverrides.boardBackground
    : DEFAULT_BOARD_THEME_BACKGROUNDS[mode];

  return deriveThemePalette(mode, background);
}

function createBoardSourcePillThemeFromPalette(palette, themeMode = 'light') {
  const mode = themeMode === 'dark' ? 'dark' : 'light';
  const defaults = DEFAULT_BOARD_THEME_PALETTES[mode] || DEFAULT_BOARD_THEME_PALETTES.light;
  const source = palette && typeof palette === 'object' ? palette : defaults;
  const surface = normalizeHexColor(source.surface, defaults.surface);
  const accent = normalizeHexColor(source.accent, defaults.accent);
  const background = mixHexColors(accent, surface, mode === 'dark' ? 0.74 : 0.88);
  const border = mixHexColors(accent, surface, mode === 'dark' ? 0.42 : 0.55);
  const readableText = ensureMinContrast(accent, background, 4.5).color;

  return {
    background,
    border,
    color: readableText,
    accent,
  };
}

function getBoardTemporalSourceTheme(boardSettings = {}) {
  const source = boardSettings && typeof boardSettings === 'object' ? boardSettings : {};
  const colorScheme = typeof source.colorScheme === 'string' ? source.colorScheme : '';

  return {
    colorScheme,
    light: createBoardSourcePillThemeFromPalette(getBoardThemePaletteFromSettings(source, 'light'), 'light'),
    dark: createBoardSourcePillThemeFromPalette(getBoardThemePaletteFromSettings(source, 'dark'), 'dark'),
  };
}

function normalizeThemeModeOverrides(rawModeOverrides) {
  const source = rawModeOverrides && typeof rawModeOverrides === 'object' ? rawModeOverrides : {};
  const boardBackground = normalizeHexColor(source.boardBackground, '');
  if (!boardBackground) {
    return {};
  }

  return { boardBackground };
}

function normalizeThemeOverrides(rawThemeOverrides) {
  const source = rawThemeOverrides && typeof rawThemeOverrides === 'object' ? rawThemeOverrides : {};
  return {
    light: normalizeThemeModeOverrides(source.light),
    dark: normalizeThemeModeOverrides(source.dark),
  };
}

function normalizeNotificationTime(value) {
  const candidate = String(value || '').trim();
  if (/^(?:0[1-9]|1\d|2[0-4]):[0-5]\d$/.test(candidate)) {
    return candidate;
  }

  return DEFAULT_BOARD_NOTIFICATION_SETTINGS.time;
}

function normalizeBoardNotificationSettings(rawNotificationSettings) {
  const source = rawNotificationSettings && typeof rawNotificationSettings === 'object'
    ? rawNotificationSettings
    : {};

  return {
    enabled: source.enabled === true,
    time: normalizeNotificationTime(source.time),
  };
}

function normalizeBoardTooltipsEnabled(value) {
  return value === false ? false : DEFAULT_BOARD_TOOLTIPS_ENABLED;
}

const DEFAULT_BOARD_WORKFLOW_SETTINGS = Object.freeze({
  autoDetectCompletedLists: true,
  completedListNames: Object.freeze([]),
  ignoredCompletedListNames: Object.freeze([]),
});
const DEFAULT_BOARD_EXTERNAL_PUBLISHED_CALENDAR_SETTINGS = Object.freeze({
  include: true,
});
const AUTO_COMPLETED_LIST_NAME_KEYS = Object.freeze([
  'complete',
  'completed',
  'closed',
  'done',
  'finished',
  'resolved',
  'shipped',
]);

function getBoardWorkflowListDisplayName(listName) {
  const normalized = String(listName || '').trim();
  if (!normalized) {
    return '';
  }

  const listNameMatch = normalized.match(/^\d{3,}-(.*?)(-[^-]{5}|-stock)$/);
  if (listNameMatch) {
    return String(listNameMatch[1] || '').trim();
  }

  return normalized;
}

function normalizeBoardWorkflowListName(value) {
  return String(value || '').trim();
}

function normalizeBoardWorkflowListIdentity(value) {
  return normalizeBoardWorkflowListName(value).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function normalizeBoardWorkflowDetectionKey(value) {
  return getBoardWorkflowListDisplayName(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isAutoDetectedCompletedListName(listName) {
  const key = normalizeBoardWorkflowDetectionKey(listName);
  return AUTO_COMPLETED_LIST_NAME_KEYS.includes(key);
}

function normalizeBoardWorkflowListNames(rawListNames) {
  const values = Array.isArray(rawListNames) ? rawListNames : [];
  const seen = new Set();
  const normalized = [];

  for (const rawName of values) {
    const name = normalizeBoardWorkflowListName(rawName);
    const identity = normalizeBoardWorkflowListIdentity(name);
    if (!name || !identity || seen.has(identity)) {
      continue;
    }

    seen.add(identity);
    normalized.push(name);
  }

  return normalized;
}

function normalizeBoardWorkflowSettings(rawWorkflowSettings) {
  const source = rawWorkflowSettings && typeof rawWorkflowSettings === 'object'
    ? rawWorkflowSettings
    : {};

  return {
    autoDetectCompletedLists: source.autoDetectCompletedLists === false
      ? false
      : DEFAULT_BOARD_WORKFLOW_SETTINGS.autoDetectCompletedLists,
    completedListNames: normalizeBoardWorkflowListNames(source.completedListNames || source.completedLists),
    ignoredCompletedListNames: normalizeBoardWorkflowListNames(source.ignoredCompletedListNames),
  };
}

function normalizeBoardExternalPublishedCalendarSettings(rawCalendarSettings) {
  const source = rawCalendarSettings && typeof rawCalendarSettings === 'object'
    ? rawCalendarSettings
    : {};

  return {
    include: source.include === false ? false : DEFAULT_BOARD_EXTERNAL_PUBLISHED_CALENDAR_SETTINGS.include,
  };
}

function isBoardListCompletedByWorkflow(listName, workflowSettings = getBoardWorkflowSettings()) {
  const normalized = normalizeBoardWorkflowSettings(workflowSettings);
  const identity = normalizeBoardWorkflowListIdentity(listName);
  if (!identity) {
    return false;
  }

  const completedListNames = new Set(normalized.completedListNames.map(normalizeBoardWorkflowListIdentity));
  if (completedListNames.has(identity)) {
    return true;
  }

  const ignoredCompletedListNames = new Set(normalized.ignoredCompletedListNames.map(normalizeBoardWorkflowListIdentity));
  if (ignoredCompletedListNames.has(identity)) {
    return false;
  }

  return normalized.autoDetectCompletedLists && isAutoDetectedCompletedListName(listName);
}

function getBoardWorkflowSettings() {
  return normalizeBoardWorkflowSettings(getBoardLabelState().workflowSettings);
}

function setBoardWorkflowSettings(workflowSettings) {
  getBoardLabelState().workflowSettings = normalizeBoardWorkflowSettings(workflowSettings);
}

function getBoardExternalPublishedCalendarSettings() {
  return normalizeBoardExternalPublishedCalendarSettings(getBoardLabelState().externalPublishedCalendarSettings);
}

function setBoardExternalPublishedCalendarSettings(calendarSettings) {
  getBoardLabelState().externalPublishedCalendarSettings = normalizeBoardExternalPublishedCalendarSettings(calendarSettings);
}

function hasThemeModeOverride(themeModeOverrides) {
  return Boolean(themeModeOverrides && typeof themeModeOverrides.boardBackground === 'string' && themeModeOverrides.boardBackground.length > 0);
}

const BOARD_DATE_FILTER_NONE = '';
const BOARD_DATE_FILTER_TODAY = 'today';
const BOARD_DATE_FILTER_OVERDUE = 'overdue';
const BOARD_DATE_FILTER_NEXT_7 = 'next:7';
const BOARD_DATE_FILTER_NEXT_14 = 'next:14';
const BOARD_DATE_FILTER_NEXT_30 = 'next:30';
const BOARD_DATE_FILTER_NEXT_DAY_COUNTS = Object.freeze({
  [BOARD_DATE_FILTER_NEXT_7]: 7,
  [BOARD_DATE_FILTER_NEXT_14]: 14,
  [BOARD_DATE_FILTER_NEXT_30]: 30,
});
const BOARD_LABEL_SCROLL_THRESHOLD = 11;

function getBoardLabelState() {
  if (!window.__boardLabelState) {
    window.__boardLabelState = {
      labels: [],
      labelsById: new Map(),
      filterIds: [],
      activeDateFilter: BOARD_DATE_FILTER_NONE,
      activeCardLabelPopover: null,
      cardCreationLabelIdsByContext: new Map(),
      colorScheme: '',
      themeOverrides: { light: {}, dark: {} },
      themePalettes: {
        light: { ...DEFAULT_BOARD_THEME_PALETTES.light },
        dark: { ...DEFAULT_BOARD_THEME_PALETTES.dark },
      },
      notificationSettings: { ...DEFAULT_BOARD_NOTIFICATION_SETTINGS },
      tooltipsEnabled: DEFAULT_BOARD_TOOLTIPS_ENABLED,
      workflowSettings: normalizeBoardWorkflowSettings({}),
      externalPublishedCalendarSettings: normalizeBoardExternalPublishedCalendarSettings({}),
      workflowRenderRequestId: 0,
      activeSettingsPanel: 'app',
      importInProgress: '',
      importSummary: null,
      importSummaryBoardRoot: '',
      settingsSaveTimer: null,
      settingsSaveInFlight: Promise.resolve(),
    };
  }

  return window.__boardLabelState;
}

function setBoardLabels(labels) {
  const state = getBoardLabelState();
  state.labels = Array.isArray(labels) ? labels.map((label) => ({ ...label })) : [];
  state.labelsById = new Map(state.labels.map((label) => [label.id, label]));

  const validIds = new Set(state.labels.map((label) => label.id));
  state.filterIds = state.filterIds.filter((id) => validIds.has(id));
}

function getBoardLabels() {
  return getBoardLabelState().labels;
}

function getBoardLabelById(labelId) {
  if (!labelId) {
    return null;
  }

  return getBoardLabelState().labelsById.get(String(labelId)) || null;
}

function getBoardThemeMode() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function getBoardColorScheme() {
  return getBoardLabelState().colorScheme || '';
}

function setBoardColorScheme(schemeId) {
  const state = getBoardLabelState();
  state.colorScheme = typeof schemeId === 'string' ? schemeId : '';
}

function getBoardThemeOverrides() {
  const state = getBoardLabelState();
  return normalizeThemeOverrides(state.themeOverrides);
}

function setBoardThemeOverrides(themeOverrides) {
  const state = getBoardLabelState();
  state.themeOverrides = normalizeThemeOverrides(themeOverrides);
}

function getBoardNotificationSettings() {
  if (typeof getAppNotificationSettings === 'function') {
    return getAppNotificationSettings();
  }

  const state = getBoardLabelState();
  return normalizeBoardNotificationSettings(state.notificationSettings);
}

function setBoardNotificationSettings(notificationSettings) {
  if (typeof setAppNotificationSettings === 'function') {
    setAppNotificationSettings(notificationSettings);
    return;
  }

  const state = getBoardLabelState();
  state.notificationSettings = normalizeBoardNotificationSettings(notificationSettings);
}

function getBoardTooltipsEnabled() {
  if (typeof getAppTooltipsEnabled === 'function') {
    return getAppTooltipsEnabled();
  }

  return normalizeBoardTooltipsEnabled(getBoardLabelState().tooltipsEnabled);
}

function setBoardTooltipsEnabled(value) {
  if (typeof setAppTooltipsEnabled === 'function') {
    setAppTooltipsEnabled(value);
    return;
  }

  const state = getBoardLabelState();
  state.tooltipsEnabled = normalizeBoardTooltipsEnabled(value);

  if (typeof setTooltipsEnabled === 'function') {
    setTooltipsEnabled(state.tooltipsEnabled);
  }
}

function getBoardThemePalettes() {
  const state = getBoardLabelState();
  return {
    light: { ...state.themePalettes.light },
    dark: { ...state.themePalettes.dark },
  };
}



function applyThemePaletteVariables(themeMode, palette) {
  const modeMap = BOARD_THEME_STYLE_VAR_MAP[themeMode];
  if (!modeMap || !palette) {
    return;
  }

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty(modeMap.boardBackground, palette.boardBackground);
  rootStyle.setProperty(modeMap.surface, palette.surface);
  rootStyle.setProperty(modeMap.text, palette.text);
  rootStyle.setProperty(modeMap.muted, palette.muted);
  rootStyle.setProperty(modeMap.border, palette.border);
  rootStyle.setProperty(modeMap.accent, palette.accent);
  rootStyle.setProperty(modeMap.accentText, palette.accentText || '#ffffff');
  rootStyle.setProperty(modeMap.shadow, palette.shadow);
  rootStyle.setProperty(modeMap.shadowCard, palette.shadowCard);
}

function syncBoardThemeMetadata() {
  const root = document.documentElement;
  if (!root || !root.dataset) {
    return;
  }

  const schemeId = getBoardColorScheme();
  if (schemeId) {
    root.dataset.boardColorScheme = schemeId;
    return;
  }

  delete root.dataset.boardColorScheme;
}

function applyColorSchemeById(schemeId, options = {}) {
  const state = getBoardLabelState();
  const scheme = getColorSchemeById(schemeId) || getDefaultColorScheme();
  setBoardColorScheme(scheme.id);

  // Clear legacy overrides when using a curated scheme
  setBoardThemeOverrides({ light: {}, dark: {} });

  const lightPalette = { ...scheme.light };
  const darkPalette = { ...scheme.dark };
  state.themePalettes = { light: lightPalette, dark: darkPalette };

  applyThemePaletteVariables('light', lightPalette);
  applyThemePaletteVariables('dark', darkPalette);
  syncBoardThemeMetadata();

  if (typeof setCustomOverTypeThemesFromBoardPalettes === 'function') {
    setCustomOverTypeThemesFromBoardPalettes(state.themePalettes);
  }

  // A board load or switch reapplies its stored palette. Restore the detected
  // Omarchy palette immediately when this board uses Signboard's default theme.
  applyBoardThemeForCurrentBoard();

  if (options.renderControls !== false) {
    renderBoardThemeSettingsControls();
  }
}

async function cycleBoardColorSchemeFromShortcut() {
  if (!window.boardRoot || COLOR_SCHEMES.length === 0) {
    return false;
  }

  const currentSchemeId = getBoardColorScheme();
  const currentIndex = COLOR_SCHEMES.findIndex((scheme) => scheme.id === currentSchemeId);
  const baseIndex = currentIndex >= 0 ? currentIndex : 0;
  const nextScheme = COLOR_SCHEMES[(baseIndex + 1) % COLOR_SCHEMES.length];

  if (!nextScheme) {
    return false;
  }

  applyColorSchemeById(nextScheme.id, { renderControls: false });

  if (typeof applyEditorThemeFromActiveMode === 'function') {
    applyEditorThemeFromActiveMode();
  }

  const state = getBoardLabelState();
  if (state.settingsSaveTimer) {
    clearTimeout(state.settingsSaveTimer);
    state.settingsSaveTimer = null;
  }

  await persistBoardSettings({ renderBoard: false, renderControls: false });

  if (typeof applyEditorThemeFromActiveMode === 'function') {
    applyEditorThemeFromActiveMode();
  }

  return true;
}

function applyDerivedBoardThemes(themeOverrides, options = {}) {
  const state = getBoardLabelState();
  const normalized = normalizeThemeOverrides(themeOverrides);
  setBoardThemeOverrides(normalized);

  const lightBackground = hasThemeModeOverride(normalized.light)
    ? normalized.light.boardBackground
    : DEFAULT_BOARD_THEME_BACKGROUNDS.light;
  const darkBackground = hasThemeModeOverride(normalized.dark)
    ? normalized.dark.boardBackground
    : DEFAULT_BOARD_THEME_BACKGROUNDS.dark;

  const lightPalette = deriveThemePalette('light', lightBackground);
  const darkPalette = deriveThemePalette('dark', darkBackground);
  state.themePalettes = {
    light: { ...lightPalette },
    dark: { ...darkPalette },
  };

  applyThemePaletteVariables('light', lightPalette);
  applyThemePaletteVariables('dark', darkPalette);
  syncBoardThemeMetadata();

  if (typeof setCustomOverTypeThemesFromBoardPalettes === 'function') {
    setCustomOverTypeThemesFromBoardPalettes(state.themePalettes);
  }

  applyBoardThemeForCurrentBoard();

  if (options.renderControls !== false) {
    renderBoardThemeSettingsControls();
  }
}

function applyBoardThemeForCurrentBoard(themeMode) {
  if (typeof syncPlannerBoardTheme === 'function') syncPlannerBoardTheme();
  const mode = themeMode || getBoardThemeMode();
  const palettes = getBoardThemePalettes();
  let editorPalettes = palettes;
  let palette = palettes[mode];
  const colorScheme = getBoardColorScheme();
  if (
    (!colorScheme || colorScheme === 'default') &&
    typeof isFollowingOmarchyTheme === 'function' &&
    isFollowingOmarchyTheme() &&
    typeof getAppOmarchyThemeStatus === 'function'
  ) {
    const omarchyPalette = getAppOmarchyThemeStatus().palette;
    if (omarchyPalette && omarchyPalette.mode === mode) {
      palette = omarchyPalette;
      editorPalettes = {
        ...palettes,
        [mode]: { ...omarchyPalette },
      };
      applyThemePaletteVariables(mode, omarchyPalette);
    }
  }
  if (!palette) {
    return;
  }

  if (typeof setCustomOverTypeThemesFromBoardPalettes === 'function') {
    setCustomOverTypeThemesFromBoardPalettes(editorPalettes);
  }
}

function getBoardLabelColor(label) {
  if (!label) {
    return '';
  }

  return getBoardThemeMode() === 'dark' ? label.colorDark : label.colorLight;
}

function createReadableLabelColors(baseColor, fallbackColor = '#3b82f6') {
  const normalizedBaseColor = normalizeHexColor(baseColor, normalizeHexColor(fallbackColor, '#3b82f6'));
  const palettes = getBoardThemePalettes();
  const darkSurface = normalizeHexColor(
    palettes && palettes.dark ? palettes.dark.surface : '',
    DEFAULT_BOARD_THEME_PALETTES.dark.surface,
  );

  const darkAdjusted = ensureMinContrast(normalizedBaseColor, darkSurface, 4.5).color;

  return {
    colorLight: normalizedBaseColor,
    colorDark: darkAdjusted,
  };
}

function getActiveBoardLabelFilterIds() {
  return getBoardLabelState().filterIds.slice();
}

function normalizeBoardDateFilter(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === BOARD_DATE_FILTER_TODAY) {
    return BOARD_DATE_FILTER_TODAY;
  }

  if (normalized === BOARD_DATE_FILTER_OVERDUE) {
    return BOARD_DATE_FILTER_OVERDUE;
  }

  if (Object.prototype.hasOwnProperty.call(BOARD_DATE_FILTER_NEXT_DAY_COUNTS, normalized)) {
    return normalized;
  }

  return BOARD_DATE_FILTER_NONE;
}

function getActiveBoardDateFilter() {
  return normalizeBoardDateFilter(getBoardLabelState().activeDateFilter);
}

function isBoardDueDateFilterActive() {
  return getActiveBoardDateFilter() !== BOARD_DATE_FILTER_NONE;
}

function getBoardDateFilterLabel(filterValue) {
  if (filterValue === BOARD_DATE_FILTER_TODAY) {
    return 'Today';
  }

  if (filterValue === BOARD_DATE_FILTER_OVERDUE) {
    return 'Overdue';
  }

  const nextDayCount = BOARD_DATE_FILTER_NEXT_DAY_COUNTS[filterValue];
  if (nextDayCount) {
    return `Next ${nextDayCount} days`;
  }

  return '';
}

function getTodayIsoDateForBoardFilters() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeBoardFilterDueDate(value) {
  const normalized = String(value || '').trim();
  if (!normalized) {
    return '';
  }

  return parseIsoDateStringToLocalDate(normalized) ? normalized : '';
}

function addDaysToBoardFilterDate(isoDate, dayCount) {
  const parsedDate = parseIsoDateStringToLocalDate(isoDate);
  if (!parsedDate) {
    return '';
  }

  parsedDate.setDate(parsedDate.getDate() + Number(dayCount || 0));
  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
  const day = String(parsedDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function doesBoardDateFilterMatchDueDate(dueDateValue, activeFilter = getActiveBoardDateFilter()) {
  const normalizedDueDate = normalizeBoardFilterDueDate(dueDateValue);
  if (!normalizedDueDate) {
    return false;
  }

  if (!activeFilter) {
    return true;
  }

  const todayIsoDate = getTodayIsoDateForBoardFilters();
  if (activeFilter === BOARD_DATE_FILTER_TODAY) {
    return normalizedDueDate === todayIsoDate;
  }

  if (activeFilter === BOARD_DATE_FILTER_OVERDUE) {
    return normalizedDueDate < todayIsoDate;
  }

  const nextDayCount = BOARD_DATE_FILTER_NEXT_DAY_COUNTS[activeFilter];
  if (nextDayCount) {
    const endIsoDate = addDaysToBoardFilterDate(todayIsoDate, nextDayCount);
    return normalizedDueDate >= todayIsoDate && normalizedDueDate <= endIsoDate;
  }

  return true;
}

function getCardFilterDueDates(cardDueDateValue, taskDueDateValues = []) {
  const dueSet = new Set();

  const addDueDate = (value) => {
    const normalized = normalizeBoardFilterDueDate(value);
    if (normalized) {
      dueSet.add(normalized);
    }
  };

  if (Array.isArray(cardDueDateValue)) {
    for (const value of cardDueDateValue) {
      addDueDate(value);
    }
  } else {
    addDueDate(cardDueDateValue);
  }

  for (const value of Array.isArray(taskDueDateValues) ? taskDueDateValues : []) {
    addDueDate(value);
  }

  return [...dueSet].sort();
}

function getActiveBoardFilterDueDates(
  cardDueDateValue,
  taskDueDateValues = [],
  incompleteTaskDueDateValues = taskDueDateValues,
  activeFilter = getActiveBoardDateFilter(),
) {
  if (activeFilter !== BOARD_DATE_FILTER_NONE) {
    return getCardFilterDueDates(
      cardDueDateValue,
      Array.isArray(incompleteTaskDueDateValues) ? incompleteTaskDueDateValues : taskDueDateValues,
    );
  }

  return getCardFilterDueDates(cardDueDateValue, taskDueDateValues);
}

function isBoardLabelFilterActive() {
  return getActiveBoardLabelFilterIds().length > 0 || isBoardDueDateFilterActive();
}

function cardMatchesBoardLabelFilter(cardLabelIds, cardDueDates = [], activeFilterDueDates = cardDueDates, options = {}) {
  const selectedFilterIds = getActiveBoardLabelFilterIds();
  const activeDateFilter = getActiveBoardDateFilter();
  const hasLabelFilters = selectedFilterIds.length > 0;

  if (!hasLabelFilters && !activeDateFilter) {
    return true;
  }

  if (activeDateFilter && options && options.isCompletedList === true) {
    return false;
  }

  const normalizedCardLabelIds = Array.isArray(cardLabelIds)
    ? cardLabelIds.map((labelId) => String(labelId))
    : [];

  const matchesLabelFilter = hasLabelFilters
    ? normalizedCardLabelIds.some((labelId) => selectedFilterIds.includes(labelId))
    : true;
  const normalizedCardDueDates = getCardFilterDueDates(activeFilterDueDates);
  const matchesDueDateFilter = activeDateFilter
    ? normalizedCardDueDates.some((dateValue) => doesBoardDateFilterMatchDueDate(dateValue, activeDateFilter))
    : true;

  return matchesLabelFilter && matchesDueDateFilter;
}

function renderBoardLabelFilterButton() {
  const button = document.getElementById('labelFilterButton');
  const summaryButton = document.getElementById('boardFilterSummaryButton');
  if (!button) {
    return;
  }

  const selectedFilterIds = getActiveBoardLabelFilterIds();
  const activeDateFilter = getActiveBoardDateFilter();
  const activeFilterCount = selectedFilterIds.length + (activeDateFilter ? 1 : 0);
  let summaryText = 'Filter cards';

  button.classList.toggle('is-active', activeFilterCount > 0);
  button.setAttribute('data-active-filters', String(activeFilterCount));

  if (activeFilterCount === 0) {
    button.setAttribute('aria-label', summaryText);
    button.setAttribute('data-sb-tooltip', summaryText);
    if (summaryButton) {
      summaryButton.classList.add('hidden');
      summaryButton.setAttribute('aria-hidden', 'true');
      summaryButton.textContent = '';
    }
    return;
  }

  if (activeFilterCount === 1) {
    if (activeDateFilter) {
      summaryText = `Filter cards: ${getBoardDateFilterLabel(activeDateFilter)}`;
      button.setAttribute('aria-label', summaryText);
      button.setAttribute('data-sb-tooltip', summaryText);
      if (summaryButton) {
        summaryButton.textContent = `${getBoardDateFilterLabel(activeDateFilter)} ×`;
        summaryButton.classList.remove('hidden');
        summaryButton.setAttribute('aria-hidden', 'false');
        summaryButton.setAttribute('aria-label', `Clear ${getBoardDateFilterLabel(activeDateFilter)} filter`);
        summaryButton.title = 'Clear filters';
      }
      return;
    }

    const selectedLabel = getBoardLabelById(selectedFilterIds[0]);
    summaryText = selectedLabel ? `Filter cards: ${selectedLabel.name}` : 'Filter cards: 1 active';
    button.setAttribute('aria-label', summaryText);
    button.setAttribute('data-sb-tooltip', summaryText);
    if (summaryButton) {
      const labelText = selectedLabel ? selectedLabel.name : '1 filter';
      summaryButton.textContent = `${labelText} ×`;
      summaryButton.classList.remove('hidden');
      summaryButton.setAttribute('aria-hidden', 'false');
      summaryButton.setAttribute('aria-label', `Clear ${labelText} filter`);
      summaryButton.title = 'Clear filters';
    }
    return;
  }

  summaryText = `Filter cards: ${activeFilterCount} active`;
  button.setAttribute('aria-label', summaryText);
  button.setAttribute('data-sb-tooltip', summaryText);
  if (summaryButton) {
    summaryButton.textContent = `${activeFilterCount} filters ×`;
    summaryButton.classList.remove('hidden');
    summaryButton.setAttribute('aria-hidden', 'false');
    summaryButton.setAttribute('aria-label', `Clear ${activeFilterCount} active filters`);
    summaryButton.title = 'Clear filters';
  }
}

async function clearActiveBoardFilters() {
  resetBoardLabelFilter();
  renderBoardLabelFilterButton();
  renderBoardLabelFilterPopover();
  await renderBoard();
}

async function handleBoardLabelFilterChange(labelId, enabled) {
  const state = getBoardLabelState();
  const next = new Set(state.filterIds);

  if (enabled) {
    next.add(labelId);
  } else {
    next.delete(labelId);
  }

  state.filterIds = [...next];
  renderBoardLabelFilterButton();
  renderBoardLabelFilterPopover();

  await renderBoard();
}

async function handleBoardDateFilterChange(filterValue, enabled) {
  const state = getBoardLabelState();
  state.activeDateFilter = enabled ? normalizeBoardDateFilter(filterValue) : BOARD_DATE_FILTER_NONE;
  renderBoardLabelFilterButton();
  renderBoardLabelFilterPopover();

  await renderBoard();
}

function renderBoardLabelFilterPopover() {
  const popover = document.getElementById('labelFilterPopover');
  if (!popover) {
    return;
  }

  const labels = getBoardLabels();
  const selectedFilterIds = new Set(getActiveBoardLabelFilterIds());
  const activeDateFilter = getActiveBoardDateFilter();
  popover.innerHTML = '';

  const createDateFilterRow = (filterValue, labelText, iconName) => {
    const row = document.createElement('label');
    row.className = 'label-popover-row';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = activeDateFilter === filterValue;
    checkbox.addEventListener('change', async (event) => {
      await handleBoardDateFilterChange(filterValue, event.target.checked);
    });

    const icon = document.createElement('i');
    icon.className = 'label-filter-feature-icon';
    icon.setAttribute('data-feather', iconName);

    const text = document.createElement('span');
    text.textContent = labelText;

    row.appendChild(checkbox);
    row.appendChild(icon);
    row.appendChild(text);

    return row;
  };

  popover.appendChild(createDateFilterRow(BOARD_DATE_FILTER_TODAY, 'Today', 'sun'));
  popover.appendChild(createDateFilterRow(BOARD_DATE_FILTER_OVERDUE, 'Overdue', 'alert-circle'));
  popover.appendChild(createDateFilterRow(BOARD_DATE_FILTER_NEXT_7, 'Next 7 days', 'calendar'));
  popover.appendChild(createDateFilterRow(BOARD_DATE_FILTER_NEXT_14, 'Next 14 days', 'calendar'));
  popover.appendChild(createDateFilterRow(BOARD_DATE_FILTER_NEXT_30, 'Next 30 days', 'calendar'));

  const separator = document.createElement('div');
  separator.className = 'label-popover-separator';
  separator.setAttribute('aria-hidden', 'true');
  popover.appendChild(separator);

  const labelList = document.createElement('div');
  labelList.className = 'label-popover-labels';

  if (labels.length >= BOARD_LABEL_SCROLL_THRESHOLD) {
    labelList.classList.add('label-popover-labels-scroll');
  }

  if (labels.length === 0) {
    const emptyState = document.createElement('p');
    emptyState.className = 'label-popover-empty';
    emptyState.textContent = 'No labels yet. Add labels in Settings.';
    labelList.appendChild(emptyState);
  }

  for (const label of labels) {
    const row = document.createElement('label');
    row.className = 'label-popover-row';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selectedFilterIds.has(label.id);
    checkbox.addEventListener('change', async (event) => {
      await handleBoardLabelFilterChange(label.id, event.target.checked);
    });

    const swatch = document.createElement('span');
    swatch.className = 'label-color-swatch';
    swatch.style.backgroundColor = getBoardLabelColor(label);

    const text = document.createElement('span');
    text.textContent = label.name;

    row.appendChild(checkbox);
    row.appendChild(swatch);
    row.appendChild(text);
    labelList.appendChild(row);
  }

  popover.appendChild(labelList);

  const clearButton = document.createElement('button');
  clearButton.type = 'button';
  clearButton.className = 'label-popover-clear';
  clearButton.textContent = 'Clear filters';
  clearButton.title = 'Clear active date and label filters';
  clearButton.disabled = selectedFilterIds.size === 0 && !activeDateFilter;
  clearButton.addEventListener('click', async () => {
    await clearActiveBoardFilters();
  });
  popover.appendChild(clearButton);

  if (typeof feather !== 'undefined' && feather && typeof feather.replace === 'function') {
    feather.replace();
  }
}

function getLabelPopoverFocusableControls(popover) {
  if (!(popover instanceof Element)) {
    return [];
  }

  return Array.from(popover.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'))
    .filter((control) => control instanceof HTMLElement)
    .filter((control) => {
      const style = window.getComputedStyle(control);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
}

function focusLabelPopoverControl(popover, index) {
  const controls = getLabelPopoverFocusableControls(popover);
  if (controls.length === 0) {
    return false;
  }

  const safeIndex = ((index % controls.length) + controls.length) % controls.length;
  controls[safeIndex].focus();
  return true;
}

function focusFirstLabelPopoverControl(popover) {
  return focusLabelPopoverControl(popover, 0);
}

function moveLabelPopoverFocus(popover, offset) {
  const controls = getLabelPopoverFocusableControls(popover);
  if (controls.length === 0) {
    return false;
  }

  const currentIndex = controls.indexOf(document.activeElement);
  const fallbackIndex = Number(offset) < 0 ? controls.length - 1 : 0;
  const nextIndex = currentIndex >= 0 ? currentIndex + Number(offset || 0) : fallbackIndex;
  return focusLabelPopoverControl(popover, nextIndex);
}

function handleLabelPopoverKeyboard(event, options = {}) {
  const popover = options.popover instanceof Element
    ? options.popover
    : (event && event.currentTarget instanceof Element ? event.currentTarget : null);
  if (!event || !popover) {
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    if (typeof options.close === 'function') {
      options.close();
    }
    const restoreFocusElement = options.restoreFocusElement;
    if (restoreFocusElement && typeof restoreFocusElement.focus === 'function') {
      restoreFocusElement.focus();
    }
    return;
  }

  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
    event.preventDefault();
    event.stopPropagation();
    moveLabelPopoverFocus(popover, 1);
    return;
  }

  if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
    event.preventDefault();
    event.stopPropagation();
    moveLabelPopoverFocus(popover, -1);
    return;
  }

  if (event.key === 'Home') {
    event.preventDefault();
    event.stopPropagation();
    focusLabelPopoverControl(popover, 0);
    return;
  }

  if (event.key === 'End') {
    event.preventDefault();
    event.stopPropagation();
    focusLabelPopoverControl(popover, getLabelPopoverFocusableControls(popover).length - 1);
  }
}

function closeBoardLabelFilterPopover() {
  const popover = document.getElementById('labelFilterPopover');
  if (!popover) {
    return;
  }

  popover.classList.add('hidden');
  popover.setAttribute('aria-hidden', 'true');
}

function positionBoardLabelFilterPopover(anchorElement, popover) {
  if (!(anchorElement instanceof Element) || !(popover instanceof Element)) {
    return;
  }

  const viewportPadding = 8;
  const anchorBounds = anchorElement.getBoundingClientRect();

  popover.style.position = 'fixed';
  popover.style.left = '0px';
  popover.style.top = '0px';

  const popoverRect = popover.getBoundingClientRect();
  const preferredLeft = anchorBounds.right - popoverRect.width;
  const clampedLeft = Math.min(
    window.innerWidth - popoverRect.width - viewportPadding,
    Math.max(viewportPadding, preferredLeft),
  );

  let nextTop = anchorBounds.bottom + 6;
  if (nextTop + popoverRect.height > window.innerHeight - viewportPadding) {
    const aboveAnchor = anchorBounds.top - popoverRect.height - 6;
    if (aboveAnchor >= viewportPadding) {
      nextTop = aboveAnchor;
    } else {
      nextTop = window.innerHeight - popoverRect.height - viewportPadding;
    }
  }

  popover.style.left = `${Math.round(clampedLeft)}px`;
  popover.style.top = `${Math.round(Math.max(viewportPadding, nextTop))}px`;
}

function closeLabelFilterIfClickOutside(target) {
  const button = document.getElementById('labelFilterButton');
  const popover = document.getElementById('labelFilterPopover');
  if (!button || !popover || popover.classList.contains('hidden')) {
    return;
  }

  if (button.contains(target) || popover.contains(target)) {
    return;
  }

  closeBoardLabelFilterPopover();
}

function closeCardLabelPopover() {
  const state = getBoardLabelState();
  if (state.activeCardLabelPopover && state.activeCardLabelPopover.parentNode) {
    state.activeCardLabelPopover.parentNode.removeChild(state.activeCardLabelPopover);
  }

  state.activeCardLabelPopover = null;
}

function isCardLabelPopoverOpen() {
  const state = getBoardLabelState();
  return Boolean(state.activeCardLabelPopover && state.activeCardLabelPopover.parentNode);
}

function closeCardLabelSelectorIfClickOutside(target) {
  const state = getBoardLabelState();
  const popover = state.activeCardLabelPopover;
  if (!popover) {
    return;
  }

  const anchor = popover.__anchorElement;
  if ((anchor && anchor.contains(target)) || popover.contains(target)) {
    return;
  }

  closeCardLabelPopover();
}

async function openBoardLabelSettingsFromPopover() {
  if (!window.boardRoot) {
    return;
  }

  closeBoardLabelFilterPopover();
  closeCardLabelPopover();
  if (typeof closeCardDatePopover === 'function') {
    closeCardDatePopover();
  }
  if (typeof closeBoardMenuPopover === 'function') {
    closeBoardMenuPopover();
  }
  if (typeof closeBoardViewPopover === 'function') {
    closeBoardViewPopover();
  }
  if (typeof closeListActionsPopover === 'function') {
    closeListActionsPopover();
  }
  if (typeof closeAllModals === 'function') {
    // This shortcut edits the card's board labels, including a foreign Planner
    // card. Retain its temporary context until these settings close as well.
    await closeAllModals({ key: 'Escape' }, { preservePlannerCardContext: true });
  }

  await ensureBoardLabelsLoaded();
  openBoardSettingsModal({
    panel: 'labels',
    initialFocus: '#boardSettingsLabels .board-settings-label-name, #btnAddBoardLabel',
  });
}

function positionCardLabelPopover(popover, anchorElement) {
  const bounds = anchorElement.getBoundingClientRect();
  popover.style.position = 'fixed';
  popover.style.top = `${Math.min(window.innerHeight - 220, bounds.bottom + 6)}px`;
  popover.style.left = `${Math.min(window.innerWidth - 260, Math.max(8, bounds.left - 60))}px`;
}

function createCardLabelCreateForm(knownSelection, unknownLabelIds, onChange) {
  const form = document.createElement('form');
  form.className = 'card-label-create-form';
  form.noValidate = true;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'card-label-create-input';
  input.placeholder = 'New label';
  input.setAttribute('aria-label', 'New label name');
  form.appendChild(input);

  const button = document.createElement('button');
  button.type = 'submit';
  button.className = 'card-label-create-button';
  button.textContent = 'Add';
  form.appendChild(button);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    event.stopPropagation();

    const labelName = String(input.value || '').trim();
    if (!labelName) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }

    input.removeAttribute('aria-invalid');
    input.disabled = true;
    button.disabled = true;

    try {
      const createdLabel = addBoardLabelDefinition({
        name: labelName,
        renderSettings: false,
      });
      await flushBoardSettingsSave();
      if (createdLabel && createdLabel.id) {
        knownSelection.add(createdLabel.id);
      }

      const orderedKnownSelection = getBoardLabels()
        .map((entry) => entry.id)
        .filter((entryId) => knownSelection.has(entryId));
      await onChange([...orderedKnownSelection, ...unknownLabelIds]);
      closeCardLabelPopover();
      if (typeof announceSignboardStatus === 'function') {
        announceSignboardStatus(`Created label "${labelName}".`);
      }
    } catch (error) {
      console.error('Unable to create label.', error);
      input.disabled = false;
      button.disabled = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }
  });

  return form;
}

function createCardLabelPopoverHeader() {
  const header = document.createElement('div');
  header.className = 'card-label-popover-header';

  const title = document.createElement('span');
  title.className = 'card-label-popover-title';
  title.textContent = 'Labels';

  const settingsButton = document.createElement('button');
  settingsButton.type = 'button';
  settingsButton.className = 'card-label-settings-shortcut';
  settingsButton.title = 'Open label settings';
  settingsButton.setAttribute('aria-label', 'Open label settings');
  settingsButton.innerHTML = '<i data-feather="settings"></i>';
  settingsButton.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await openBoardLabelSettingsFromPopover();
  });

  header.append(title, settingsButton);
  return header;
}

function focusFirstCardLabelPopoverControl(popover) {
  if (!popover || typeof popover.querySelector !== 'function') {
    return false;
  }

  const preferredControl = popover.querySelector(
    '.label-popover-row input:not(:disabled), .card-label-create-input:not(:disabled)',
  );
  if (preferredControl && typeof preferredControl.focus === 'function') {
    preferredControl.focus();
    return true;
  }

  return focusFirstLabelPopoverControl(popover);
}

function createCardLabelPopoverContent(selectedLabelIds, onChange) {
  const labels = getBoardLabels();
  const knownLabelIds = new Set(labels.map((label) => label.id));
  const unknownLabelIds = selectedLabelIds.filter((labelId) => !knownLabelIds.has(labelId));
  const knownSelection = new Set(selectedLabelIds.filter((labelId) => knownLabelIds.has(labelId)));

  const fragment = document.createDocumentFragment();
  fragment.appendChild(createCardLabelPopoverHeader());

  if (labels.length === 0) {
    const emptyState = document.createElement('p');
    emptyState.className = 'label-popover-empty';
    emptyState.textContent = 'No labels yet.';
    fragment.appendChild(emptyState);
  }

  for (const label of labels) {
    const row = document.createElement('label');
    row.className = 'label-popover-row';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = knownSelection.has(label.id);
    checkbox.addEventListener('change', async (event) => {
      if (event.target.checked) {
        knownSelection.add(label.id);
      } else {
        knownSelection.delete(label.id);
      }

      const orderedKnownSelection = labels
        .map((entry) => entry.id)
        .filter((entryId) => knownSelection.has(entryId));

      const nextLabelIds = [...orderedKnownSelection, ...unknownLabelIds];
      await onChange(nextLabelIds);
    });

    const swatch = document.createElement('span');
    swatch.className = 'label-color-swatch';
    swatch.style.backgroundColor = getBoardLabelColor(label);

    const text = document.createElement('span');
    text.textContent = label.name;

    row.appendChild(checkbox);
    row.appendChild(swatch);
    row.appendChild(text);
    fragment.appendChild(row);
  }

  if (unknownLabelIds.length > 0) {
    const unknownHint = document.createElement('p');
    unknownHint.className = 'label-popover-empty';
    unknownHint.textContent = `${unknownLabelIds.length} unknown label reference(s) preserved`;
    fragment.appendChild(unknownHint);
  }

  const separator = document.createElement('div');
  separator.className = 'label-popover-separator';
  separator.setAttribute('aria-hidden', 'true');
  fragment.appendChild(separator);
  fragment.appendChild(createCardLabelCreateForm(knownSelection, unknownLabelIds, onChange));

  return fragment;
}

function toggleCardLabelSelector(anchorElement, cardPath, selectedLabelIds, onChange) {
  const state = getBoardLabelState();
  const popover = state.activeCardLabelPopover;

  if (typeof destroyActiveDueDatePicker === 'function') {
    destroyActiveDueDatePicker();
  }
  if (typeof closeCardDatePopover === 'function') {
    closeCardDatePopover();
  }

  if (popover && popover.__anchorElement === anchorElement) {
    closeCardLabelPopover();
    return;
  }

  closeBoardLabelFilterPopover();
  closeCardLabelPopover();
  if (typeof closeListActionsPopover === 'function') {
    closeListActionsPopover();
  }

  const menu = document.createElement('div');
  menu.className = 'label-popover card-label-popover';
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', 'Card labels');
  menu.setAttribute('aria-hidden', 'false');
  menu.setAttribute('data-sb-modal-layer', '');
  menu.inert = false;
  menu.removeAttribute('data-sb-modal-inert');
  menu.__anchorElement = anchorElement;
  menu.__cardPath = cardPath;

  const content = createCardLabelPopoverContent(
    Array.isArray(selectedLabelIds) ? selectedLabelIds : [],
    onChange,
  );
  menu.appendChild(content);

  menu.addEventListener('click', (event) => {
    event.stopPropagation();
  });
  menu.addEventListener('keydown', (event) => {
    handleLabelPopoverKeyboard(event, {
      popover: menu,
      close: closeCardLabelPopover,
      restoreFocusElement: anchorElement,
    });
  });

  document.body.appendChild(menu);
  if (typeof feather !== 'undefined' && feather && typeof feather.replace === 'function') {
    feather.replace();
  }
  positionCardLabelPopover(menu, anchorElement);
  focusFirstCardLabelPopoverControl(menu);

  state.activeCardLabelPopover = menu;
}

function normalizeCardCreationLabelContext(contextId) {
  return String(contextId || 'default').trim() || 'default';
}

function getCardCreationLabelIds(contextId = 'default') {
  const state = getBoardLabelState();
  const key = normalizeCardCreationLabelContext(contextId);
  const values = state.cardCreationLabelIdsByContext.get(key);
  return Array.isArray(values) ? values.slice() : [];
}

function getCardCreationLabelButton(contextId = 'default') {
  const key = normalizeCardCreationLabelContext(contextId);
  const buttonId = key === 'quick-add' ? 'quickAddCardLabelButton' : 'newCardLabelButton';
  return document.getElementById(buttonId);
}

function renderCardCreationLabelButton(contextId = 'default') {
  const button = getCardCreationLabelButton(contextId);
  if (!button) {
    return;
  }

  const selectedLabelIds = getCardCreationLabelIds(contextId);
  const labelNames = selectedLabelIds
    .map((labelId) => getBoardLabelById(labelId))
    .filter(Boolean)
    .map((label) => String(label.name || '').trim())
    .filter(Boolean);
  const text = button.querySelector('.new-card-label-button-text');
  const summary = labelNames.length === 0
    ? 'Labels'
    : (labelNames.length === 1 ? labelNames[0] : `${labelNames.length} labels`);

  if (text) {
    text.textContent = summary;
  }
  button.classList.toggle('has-labels', labelNames.length > 0);
  button.setAttribute('aria-label', labelNames.length > 0 ? `Edit labels: ${labelNames.join(', ')}` : 'Set labels');
  button.title = labelNames.length > 0 ? `Labels: ${labelNames.join(', ')}` : 'Set labels';
}

function setCardCreationLabelIds(contextId = 'default', labelIds = []) {
  const state = getBoardLabelState();
  const key = normalizeCardCreationLabelContext(contextId);
  const normalizedIds = Array.isArray(labelIds)
    ? labelIds.map((labelId) => String(labelId)).filter(Boolean)
    : [];

  if (normalizedIds.length > 0) {
    state.cardCreationLabelIdsByContext.set(key, normalizedIds);
  } else {
    state.cardCreationLabelIdsByContext.delete(key);
  }

  renderCardCreationLabelButton(key);
}

function resetCardCreationLabelSelection(contextId = 'default') {
  setCardCreationLabelIds(contextId, []);
}

function getCardCreationFrontmatter(contextId = 'default') {
  const labelIds = getCardCreationLabelIds(contextId);
  return labelIds.length > 0 ? { labels: labelIds } : {};
}

function initializeCardCreationLabelButton(contextId = 'default') {
  const key = normalizeCardCreationLabelContext(contextId);
  const button = getCardCreationLabelButton(key);
  if (!button) {
    return;
  }

  button.onclick = (event) => {
    event.preventDefault();
    event.stopPropagation();

    toggleCardLabelSelector(
      button,
      '',
      getCardCreationLabelIds(key),
      async (nextLabelIds) => {
        setCardCreationLabelIds(key, nextLabelIds);
      },
    );
  };

  renderCardCreationLabelButton(key);
}

function createBoardSettingsLabelRow(label, index) {
  const row = document.createElement('div');
  row.className = 'board-settings-label-row';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.value = label.name;
  nameInput.placeholder = `Label ${index + 1}`;
  nameInput.className = 'board-settings-label-name';
  nameInput.addEventListener('input', (event) => {
    updateBoardLabel(index, 'name', event.target.value);
  });

  const lightInput = document.createElement('input');
  lightInput.type = 'color';
  lightInput.value = label.colorLight;
  lightInput.className = 'board-settings-label-color';
  lightInput.title = 'Label color';
  const handleColorChange = (event) => {
    updateBoardLabel(index, 'colorLight', event.target.value);
  };
  lightInput.addEventListener('input', handleColorChange);
  lightInput.addEventListener('change', handleColorChange);

  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.className = 'board-settings-label-delete';
  deleteButton.innerHTML = '<i data-feather="trash-2"></i>';
  deleteButton.title = 'Delete label';
  deleteButton.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await deleteBoardLabelDefinition(label.id);
  });

  row.appendChild(nameInput);
  row.appendChild(lightInput);
  row.appendChild(deleteButton);

  return row;
}

function renderBoardSettingsLabels() {
  const labelsContainer = document.getElementById('boardSettingsLabels');
  if (!labelsContainer) {
    return;
  }

  labelsContainer.innerHTML = '';
  const labels = getBoardLabels();

  for (const [index, label] of labels.entries()) {
    labelsContainer.appendChild(createBoardSettingsLabelRow(label, index));
  }

  if (typeof feather !== 'undefined' && feather && typeof feather.replace === 'function') {
    feather.replace();
  }
}

function renderThemeModePreview(themeMode, palette) {
  const preview = document.getElementById(`boardTheme${themeMode === 'auto' ? 'Auto' : themeMode === 'light' ? 'Light' : 'Dark'}Preview`);
  if (!preview || !palette) {
    return;
  }

  preview.style.background = palette.boardBackground;
  preview.style.color = palette.text;
  preview.style.borderColor = palette.border;
  preview.style.boxShadow = `0 6px 14px ${palette.shadow}`;
  preview.innerHTML = '';

  const previewSurface = document.createElement('span');
  previewSurface.className = 'board-theme-preview-surface';
  previewSurface.style.background = palette.surface;
  previewSurface.style.borderColor = palette.border;
  previewSurface.style.color = palette.text;
  previewSurface.style.boxShadow = `0 4px 10px ${palette.shadowCard}`;

  const title = document.createElement('strong');
  title.textContent = themeMode === 'auto' ? 'Follow system' : 'Card title';

  const body = document.createElement('span');
  body.textContent = themeMode === 'auto' ? 'Changes automatically' : 'Notes and details';
  body.style.color = palette.muted;

  const accent = document.createElement('span');
  accent.textContent = 'Primary';
  accent.className = 'board-theme-preview-button';
  accent.style.background = palette.accent;
  accent.style.borderColor = palette.border;
  accent.style.color = palette.accentText || chooseReadableTextColor(palette.accent).color;

  previewSurface.appendChild(title);
  previewSurface.appendChild(body);
  previewSurface.appendChild(accent);
  preview.appendChild(previewSurface);
}

function renderBoardThemeSettingsControls() {
  const palettes = getBoardThemePalettes();
  boardColorSchemePicker.render();

  renderThemeModePreview('light', palettes.light);
  renderThemeModePreview('dark', palettes.dark);
  renderThemeModePreview('auto', palettes[typeof getSystemThemeMode === 'function' ? getSystemThemeMode() : 'light']);
  if (typeof renderAppearanceModeControls === 'function') renderAppearanceModeControls();
}

async function applyThemeOverridesToOpenBoards() {
  if (!window.boardRoot) {
    return;
  }

  const sourceOverrides = getBoardThemeOverrides();
  const sourceBoard = window.boardRoot;
  const openBoards = typeof getStoredOpenBoards === 'function' ? getStoredOpenBoards() : [sourceBoard];

  const targets = Array.isArray(openBoards) ? openBoards : [];
  for (const boardPath of targets) {
    if (!boardPath) {
      continue;
    }

    await window.board.updateBoardSettings(boardPath, {
      colorScheme: getBoardColorScheme(),
      themeOverrides: sourceOverrides,
    });
  }

  if (window.boardRoot === sourceBoard) {
    await ensureBoardLabelsLoaded();
    await renderBoard();
  }
}

function updateBoardLabel(index, key, value) {
  const labels = getBoardLabels();
  if (!labels[index]) {
    return;
  }

  const nextLabels = labels.map((label, labelIndex) => {
    if (labelIndex !== index) {
      return { ...label };
    }

    if (key === 'colorLight') {
      const nextColors = createReadableLabelColors(String(value || ''), label.colorLight);
      return {
        ...label,
        colorLight: nextColors.colorLight,
        colorDark: nextColors.colorDark,
      };
    }

    return {
      ...label,
      [key]: key === 'name' ? String(value || '') : String(value || '').toLowerCase(),
    };
  });

  setBoardLabels(nextLabels);
  renderBoardLabelFilterButton();
  renderBoardLabelFilterPopover();
  scheduleBoardLabelSettingsSave();
}

function generateBoardLabelId() {
  return `label-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getNextBoardLabelColors() {
  const labels = getBoardLabels();
  const colorPair = BOARD_LABEL_COLOR_PALETTE[labels.length % BOARD_LABEL_COLOR_PALETTE.length];
  return { ...colorPair };
}

function addBoardLabelDefinition(options = {}) {
  const sourceOptions = typeof options === 'string' ? { name: options } : (options && typeof options === 'object' ? options : {});
  const labels = getBoardLabels();
  const nextIndex = labels.length + 1;
  const requestedName = String(sourceOptions.name || '').trim();
  const candidateColors = getNextBoardLabelColors();
  const colors = createReadableLabelColors(candidateColors.colorLight, candidateColors.colorLight);
  const newLabel = {
    id: generateBoardLabelId(),
    name: requestedName || `Label ${nextIndex}`,
    colorLight: colors.colorLight,
    colorDark: colors.colorDark,
  };

  const nextLabels = [
    ...labels.map((label) => ({ ...label })),
    newLabel,
  ];

  setBoardLabels(nextLabels);
  if (sourceOptions.renderSettings !== false) {
    renderBoardSettingsLabels();
  }
  renderBoardLabelFilterButton();
  renderBoardLabelFilterPopover();
  scheduleBoardLabelSettingsSave();
  return newLabel;
}

async function removeBoardLabelReferencesFromCards(labelId) {
  if (!window.boardRoot || !labelId) {
    return 0;
  }

  const targetLabelId = String(labelId);
  const listNames = await window.board.listLists(window.boardRoot);
  const listEntries = await Promise.all(
    (Array.isArray(listNames) ? listNames : []).map(async (listName) => {
      const listPath = `${window.boardRoot}${listName}`;
      const cardNames = await window.board.listCards(listPath);
      return {
        listPath,
        cardNames: Array.isArray(cardNames) ? cardNames : [],
      };
    }),
  );

  let updatedCardCount = 0;
  for (const { listPath, cardNames } of listEntries) {
    for (const cardName of cardNames) {
      const cardPath = `${listPath}/${cardName}`;
      const card = await window.board.readCard(cardPath);
      const currentLabelIds = card && card.frontmatter && Array.isArray(card.frontmatter.labels)
        ? card.frontmatter.labels.map((entryId) => String(entryId))
        : [];

      if (!currentLabelIds.includes(targetLabelId)) {
        continue;
      }

      const nextLabelIds = currentLabelIds.filter((entryId) => entryId !== targetLabelId);
      await window.board.updateFrontmatter(cardPath, { labels: nextLabelIds });
      updatedCardCount += 1;
    }
  }

  return updatedCardCount;
}

async function deleteBoardLabelDefinition(labelId) {
  const targetLabelId = String(labelId || '');
  if (!targetLabelId) {
    return;
  }

  const labels = getBoardLabels();
  const label = labels.find((entry) => entry.id === targetLabelId);
  if (!label) {
    return;
  }

  const labelName = String(label.name || '').trim() || 'this label';
  const warningMessage = `Delete "${labelName}"?\n\nDeleting this label will remove it from every card in this board.`;
  if (!window.confirm(warningMessage)) {
    return;
  }

  if (typeof flushAppSettingsSave === 'function') {
    await flushAppSettingsSave();
  }
  await flushBoardSettingsSave();
  closeCardLabelPopover();

  const nextLabels = labels
    .filter((entry) => entry.id !== targetLabelId)
    .map((entry) => ({ ...entry }));

  setBoardLabels(nextLabels);
  renderBoardSettingsLabels();
  renderBoardLabelFilterButton();
  renderBoardLabelFilterPopover();
  scheduleBoardLabelSettingsSave();

  try {
    await removeBoardLabelReferencesFromCards(targetLabelId);
    await flushBoardSettingsSave();
    await renderBoard();
  } catch (error) {
    console.error('Unable to delete board label.', error);
  }
}

function scheduleBoardSettingsSave() {
  const state = getBoardLabelState();

  if (state.settingsSaveTimer) {
    clearTimeout(state.settingsSaveTimer);
  }

  state.settingsSaveTimer = setTimeout(() => {
    state.settingsSaveTimer = null;
    persistBoardSettings();
  }, 250);
}

function scheduleBoardLabelSettingsSave() {
  scheduleBoardSettingsSave();
}

function persistBoardSettings(options = {}) {
  const state = getBoardLabelState();
  const shouldRenderBoard = options.renderBoard !== false;
  const shouldRenderControls = options.renderControls !== false;

  state.settingsSaveInFlight = state.settingsSaveInFlight
    .then(async () => {
      if (!window.boardRoot) {
        return;
      }

      const result = await window.board.updateBoardSettings(window.boardRoot, {
        labels: getBoardLabels(),
        colorScheme: getBoardColorScheme(),
        themeOverrides: getBoardThemeOverrides(),
        workflow: getBoardWorkflowSettings(),
        externalPublishedCalendar: getBoardExternalPublishedCalendarSettings(),
      });
      setBoardLabels(result.labels || []);
      setBoardWorkflowSettings(result.workflow || {});
      setBoardExternalPublishedCalendarSettings(result.externalPublishedCalendar || {});
      const savedSchemeId = result.colorScheme || '';
      if (savedSchemeId && getColorSchemeById(savedSchemeId)) {
        applyColorSchemeById(savedSchemeId, { renderControls: false });
      } else {
        applyDerivedBoardThemes(result.themeOverrides || {}, { renderControls: false });
      }
      if (shouldRenderControls && !isBoardSettingsModalOpen()) {
        renderBoardSettingsLabels();
        renderBoardThemeSettingsControls();
        renderBoardGeneralSettingsControls();
        renderBoardWorkflowSettingsControls();
        renderBoardExternalPublishedCalendarSettingsControls();
        renderAppSettingsControls();
      }
      if (shouldRenderControls) {
        renderBoardLabelFilterButton();
        renderBoardLabelFilterPopover();
      }
      if (shouldRenderBoard) {
        await renderBoard();
        if (typeof isPlannerOpen === 'function' && isPlannerOpen() && typeof renderPlannerView === 'function') {
          await renderPlannerView();
        }
      }
    })
    .catch((error) => {
      console.error('Unable to save settings.', error);
    });

  return state.settingsSaveInFlight;
}

function persistBoardLabelSettings() {
  return persistBoardSettings();
}

async function flushBoardSettingsSave() {
  const state = getBoardLabelState();

  if (state.settingsSaveTimer) {
    clearTimeout(state.settingsSaveTimer);
    state.settingsSaveTimer = null;
    await persistBoardSettings();
    return;
  }

  await state.settingsSaveInFlight;
}

async function flushBoardLabelSettingsSave() {
  await flushBoardSettingsSave();
}

function sanitizeBoardDirectoryName(rawName) {
  return String(rawName || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[ .]+$/g, '');
}

function getBoardRootInfo(boardRoot = window.boardRoot) {
  const normalizedRoot = normalizeBoardPath(boardRoot);
  if (!normalizedRoot) {
    return null;
  }

  const trimmedRoot = normalizedRoot.replace(/\/+$/, '');
  const separatorIndex = trimmedRoot.lastIndexOf('/');
  const parentRoot = separatorIndex >= 0 ? `${trimmedRoot.slice(0, separatorIndex)}/` : '';
  const boardName = separatorIndex >= 0 ? trimmedRoot.slice(separatorIndex + 1) : trimmedRoot;

  return {
    normalizedRoot,
    parentRoot,
    boardName,
  };
}

function renderBoardSettingsPanelState() {
  const state = getBoardLabelState();
  const activePanel = String(state.activeSettingsPanel || 'app');
  const navButtons = document.querySelectorAll('.board-settings-nav-button[data-settings-panel]');
  const panels = document.querySelectorAll('.board-settings-panel[data-settings-panel]');

  for (const button of navButtons) {
    const panelId = String(button.getAttribute('data-settings-panel') || '');
    const isActive = panelId === activePanel;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-selected', isActive ? 'true' : 'false');
    const panel = document.querySelector(`.board-settings-panel[data-settings-panel="${panelId}"]`);
    if (panel && panel.id) {
      button.setAttribute('aria-controls', panel.id);
    }
  }

  for (const panel of panels) {
    const panelId = String(panel.getAttribute('data-settings-panel') || '');
    const isActive = panelId === activePanel;
    panel.classList.toggle('is-active', isActive);
    panel.setAttribute('aria-hidden', isActive ? 'false' : 'true');
  }
}

function setActiveBoardSettingsPanel(panelId) {
  const normalizedPanelId = ['app', 'notifications', 'smart-actions', 'general', 'labels', 'colors', 'workflow', 'obsidian', 'import'].includes(panelId)
    ? panelId
    : 'app';
  const state = getBoardLabelState();
  if (normalizedPanelId !== 'colors') boardColorSchemePicker.close();
  state.activeSettingsPanel = normalizedPanelId;
  renderBoardSettingsPanelState();
}

function getBoardSettingsNavButtons() {
  return Array.from(document.querySelectorAll('.board-settings-nav-button[data-settings-panel]'))
    .filter((button) => button instanceof HTMLButtonElement)
    .filter((button) => !button.disabled);
}

function focusBoardSettingsNavButton(button) {
  if (!(button instanceof HTMLButtonElement)) {
    return false;
  }

  const panelId = String(button.getAttribute('data-settings-panel') || '');
  if (!panelId) {
    return false;
  }

  button.focus();
  setActiveBoardSettingsPanel(panelId);
  return true;
}

function focusBoardSettingsNavButtonByIndex(index) {
  const buttons = getBoardSettingsNavButtons();
  if (buttons.length === 0) {
    return false;
  }

  const safeIndex = ((index % buttons.length) + buttons.length) % buttons.length;
  return focusBoardSettingsNavButton(buttons[safeIndex]);
}

function moveBoardSettingsNavFocus(button, offset) {
  const buttons = getBoardSettingsNavButtons();
  if (buttons.length === 0) {
    return false;
  }

  const currentIndex = buttons.indexOf(button);
  const fallbackIndex = Number(offset) < 0 ? buttons.length - 1 : 0;
  const nextIndex = currentIndex >= 0 ? currentIndex + Number(offset || 0) : fallbackIndex;
  return focusBoardSettingsNavButtonByIndex(nextIndex);
}

function handleBoardSettingsNavKeydown(event) {
  if (!event || !(event.currentTarget instanceof HTMLButtonElement)) {
    return;
  }

  const button = event.currentTarget;

  if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
    event.preventDefault();
    event.stopPropagation();
    moveBoardSettingsNavFocus(button, 1);
    return;
  }

  if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
    event.preventDefault();
    event.stopPropagation();
    moveBoardSettingsNavFocus(button, -1);
    return;
  }

  if (event.key === 'Home') {
    event.preventDefault();
    event.stopPropagation();
    focusBoardSettingsNavButtonByIndex(0);
    return;
  }

  if (event.key === 'End') {
    event.preventDefault();
    event.stopPropagation();
    focusBoardSettingsNavButtonByIndex(getBoardSettingsNavButtons().length - 1);
  }
}

function getBoardSettingsNavButtonId(panelId) {
  const normalizedPanelId = String(panelId || '');
  const navButtonIds = {
    app: 'boardSettingsNavApp',
    notifications: 'boardSettingsNavNotifications',
    'smart-actions': 'boardSettingsNavSmartActions',
    general: 'boardSettingsNavGeneral',
    labels: 'boardSettingsNavLabels',
    colors: 'boardSettingsNavColors',
    workflow: 'boardSettingsNavWorkflow',
    obsidian: 'boardSettingsNavObsidian',
    import: 'boardSettingsNavImport',
  };

  return navButtonIds[normalizedPanelId] || navButtonIds.app;
}

function renderBoardGeneralSettingsControls() {
  const boardNameInput = document.getElementById('boardSettingsBoardNameInput');
  const boardPathInput = document.getElementById('boardSettingsBoardPathInput');
  const duplicateNameInput = document.getElementById('boardSettingsDuplicateNameInput');
  const duplicateStatus = document.getElementById('boardSettingsDuplicateStatus');
  const tooltipsToggle = document.getElementById('boardSettingsTooltipsToggle');
  const boardInfo = getBoardRootInfo();

  if (boardNameInput) {
    boardNameInput.value = boardInfo ? boardInfo.boardName : '';
  }

  if (boardPathInput) {
    boardPathInput.value = boardInfo ? boardInfo.normalizedRoot.replace(/\/+$/, '') : '';
  }

  if (duplicateNameInput) {
    const currentSourceRoot = duplicateNameInput.dataset.sourceBoardRoot || '';
    if (!boardInfo) {
      duplicateNameInput.value = '';
      duplicateNameInput.dataset.sourceBoardRoot = '';
    } else if (currentSourceRoot !== boardInfo.normalizedRoot || !duplicateNameInput.value.trim()) {
      duplicateNameInput.value = `${boardInfo.boardName} Copy`;
      duplicateNameInput.dataset.sourceBoardRoot = boardInfo.normalizedRoot;
    }
  }

  if (duplicateStatus) {
    duplicateStatus.textContent = '';
    duplicateStatus.classList.remove('is-success', 'is-warning');
  }

  if (tooltipsToggle) {
    tooltipsToggle.checked = getBoardTooltipsEnabled();
  }
}

function removeWorkflowListName(listNames, listName) {
  const targetIdentity = normalizeBoardWorkflowListIdentity(listName);
  return normalizeBoardWorkflowListNames(listNames)
    .filter((candidate) => normalizeBoardWorkflowListIdentity(candidate) !== targetIdentity);
}

function addWorkflowListName(listNames, listName) {
  const next = removeWorkflowListName(listNames, listName);
  const normalizedName = normalizeBoardWorkflowListName(listName);
  if (normalizedName) {
    next.push(normalizedName);
  }
  return next;
}

function updateBoardWorkflowAutoDetection(enabled) {
  const current = getBoardWorkflowSettings();
  setBoardWorkflowSettings({
    ...current,
    autoDetectCompletedLists: Boolean(enabled),
  });
  renderBoardWorkflowSettingsControls();
  scheduleBoardSettingsSave();
}

function updateBoardWorkflowCompletedList(listName, enabled) {
  const current = getBoardWorkflowSettings();
  const isAutoDetected = current.autoDetectCompletedLists && isAutoDetectedCompletedListName(listName);
  let completedListNames = removeWorkflowListName(current.completedListNames, listName);
  let ignoredCompletedListNames = removeWorkflowListName(current.ignoredCompletedListNames, listName);

  if (enabled) {
    completedListNames = addWorkflowListName(completedListNames, listName);
  } else if (isAutoDetected) {
    ignoredCompletedListNames = addWorkflowListName(ignoredCompletedListNames, listName);
  }

  setBoardWorkflowSettings({
    ...current,
    completedListNames,
    ignoredCompletedListNames,
  });
  renderBoardWorkflowSettingsControls();
  scheduleBoardSettingsSave();
}

function updateBoardExternalPublishedCalendarInclude(enabled) {
  setBoardExternalPublishedCalendarSettings({
    include: Boolean(enabled),
  });
  renderBoardExternalPublishedCalendarSettingsControls();
  scheduleBoardSettingsSave();
}

function renderWorkflowListRow(listName, workflowSettings) {
  const row = document.createElement('label');
  row.className = 'board-workflow-list-row';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = isBoardListCompletedByWorkflow(listName, workflowSettings);
  checkbox.addEventListener('change', (event) => {
    updateBoardWorkflowCompletedList(listName, Boolean(event.target.checked));
  });

  const content = document.createElement('span');
  content.className = 'board-workflow-list-content';

  const title = document.createElement('span');
  title.className = 'board-workflow-list-title';
  title.textContent = getBoardWorkflowListDisplayName(listName) || listName;
  content.appendChild(title);

  const metaParts = [];
  if (workflowSettings.autoDetectCompletedLists && isAutoDetectedCompletedListName(listName)) {
    metaParts.push('Auto-detected');
  }
  metaParts.push(listName);

  const meta = document.createElement('span');
  meta.className = 'board-workflow-list-meta';
  meta.textContent = metaParts.join(' · ');
  content.appendChild(meta);

  row.appendChild(checkbox);
  row.appendChild(content);
  return row;
}

function renderBoardExternalPublishedCalendarSettingsControls() {
  const includeToggle = document.getElementById('boardSettingsExternalCalendarIncludeToggle');
  if (!includeToggle) {
    return;
  }

  const settings = getBoardExternalPublishedCalendarSettings();
  includeToggle.checked = settings.include;
}

async function renderBoardWorkflowSettingsControls() {
  const autoDetectToggle = document.getElementById('boardSettingsAutoDetectCompletedListsToggle');
  const listsContainer = document.getElementById('boardSettingsWorkflowLists');
  const workflowSettings = getBoardWorkflowSettings();

  if (autoDetectToggle) {
    autoDetectToggle.checked = workflowSettings.autoDetectCompletedLists;
  }

  if (!listsContainer) {
    return;
  }

  const state = getBoardLabelState();
  const requestId = state.workflowRenderRequestId + 1;
  state.workflowRenderRequestId = requestId;
  listsContainer.replaceChildren();

  if (!window.boardRoot || !window.board || typeof window.board.listLists !== 'function') {
    const empty = document.createElement('p');
    empty.className = 'boardSettingsHint';
    empty.textContent = 'Open a board to configure workflow lists.';
    listsContainer.appendChild(empty);
    return;
  }

  const boardRootAtRequest = normalizeBoardPath(window.boardRoot);
  const loading = document.createElement('p');
  loading.className = 'boardSettingsHint';
  loading.textContent = 'Loading lists...';
  listsContainer.appendChild(loading);

  try {
    const listNames = await window.board.listLists(window.boardRoot);
    if (
      state.workflowRenderRequestId !== requestId ||
      normalizeBoardPath(window.boardRoot) !== boardRootAtRequest
    ) {
      return;
    }

    listsContainer.replaceChildren();
    const visibleLists = Array.isArray(listNames) ? listNames : [];
    if (visibleLists.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'boardSettingsHint';
      empty.textContent = 'This board has no lists yet.';
      listsContainer.appendChild(empty);
      return;
    }

    for (const listName of visibleLists) {
      listsContainer.appendChild(renderWorkflowListRow(listName, workflowSettings));
    }
  } catch (error) {
    console.error('Unable to load board workflow lists.', error);
    if (state.workflowRenderRequestId !== requestId) {
      return;
    }

    listsContainer.replaceChildren();
    const empty = document.createElement('p');
    empty.className = 'boardSettingsHint';
    empty.textContent = 'Unable to load lists for this board.';
    listsContainer.appendChild(empty);
  }
}

function renderNotificationSettingsControls() {
  const notificationsToggle = document.getElementById('boardSettingsNotificationsToggle');
  const notificationsTimeInput = document.getElementById('boardSettingsNotificationsTime');
  const notifications = getBoardNotificationSettings();

  if (notificationsToggle) {
    notificationsToggle.checked = notifications.enabled;
  }

  if (notificationsTimeInput) {
    notificationsTimeInput.value = notifications.time;
  }
}

function formatImportSummaryText(summary) {
  if (!summary || typeof summary !== 'object') {
    return '';
  }

  const sources = Array.isArray(summary.sources) ? summary.sources.length : 0;
  const parts = [
    `Imported ${sources === 1 ? '1 source' : `${sources} sources`}.`,
    `${summary.listsCreated || 0} list${summary.listsCreated === 1 ? '' : 's'} created.`,
    `${summary.cardsCreated || 0} card${summary.cardsCreated === 1 ? '' : 's'} created.`,
  ];

  if ((summary.labelsCreated || 0) > 0) {
    parts.push(`${summary.labelsCreated} label${summary.labelsCreated === 1 ? '' : 's'} created.`);
  }

  if ((summary.archivedCards || 0) > 0) {
    parts.push(`${summary.archivedCards} archived.`);
  }

  return parts.join(' ');
}

function getBoardImportOverrides() {
  if (typeof window === 'undefined') {
    return null;
  }

  const overrides = window[BOARD_IMPORT_TEST_OVERRIDE_KEY];
  return overrides && typeof overrides === 'object' ? overrides : null;
}

function getBoardImportPicker() {
  const overrides = getBoardImportOverrides();
  if (overrides && typeof overrides.pickImportSources === 'function') {
    return overrides.pickImportSources;
  }

  return window.chooser && typeof window.chooser.pickImportSources === 'function'
    ? window.chooser.pickImportSources
    : null;
}

function getBoardImportRunner(importer) {
  const overrides = getBoardImportOverrides();
  const overrideKey = importer === 'trello'
    ? 'importTrello'
    : importer === 'tasksmd'
      ? 'importTasksMd'
      : 'importObsidian';
  if (overrides && typeof overrides[overrideKey] === 'function') {
    return overrides[overrideKey];
  }

  if (!window.board) {
    return null;
  }

  const defaultRunner = importer === 'trello'
    ? window.board.importTrello
    : importer === 'tasksmd'
      ? window.board.importTasksMd
      : window.board.importObsidian;
  return typeof defaultRunner === 'function' ? defaultRunner : null;
}

function renderBoardImportControls() {
  const state = getBoardLabelState();
  const trelloButton = document.getElementById('btnImportBoardFromTrello');
  const obsidianButton = document.getElementById('btnImportBoardFromObsidian');
  const tasksMdButton = document.getElementById('btnImportBoardFromTasksMd');
  const status = document.getElementById('boardSettingsImportStatus');
  const warnings = document.getElementById('boardSettingsImportWarnings');
  const isBusy = Boolean(state.importInProgress);
  const canImport = Boolean(window.boardRoot) && !isBusy;
  const currentBoardRoot = normalizeBoardPath(window.boardRoot);
  const summaryBoardRoot = normalizeBoardPath(state.importSummaryBoardRoot);
  const hasVisibleSummary = Boolean(state.importSummary) && summaryBoardRoot === currentBoardRoot;

  if (trelloButton) {
    trelloButton.disabled = !canImport;
    trelloButton.textContent = state.importInProgress === 'trello' ? 'Importing Trello' : 'Import from Trello';
  }

  if (obsidianButton) {
    obsidianButton.disabled = !canImport;
    obsidianButton.textContent = state.importInProgress === 'obsidian' ? 'Importing Obsidian' : 'Import from Obsidian';
  }

  if (tasksMdButton) {
    tasksMdButton.disabled = !canImport;
    tasksMdButton.textContent = state.importInProgress === 'tasksmd' ? 'Importing Tasks.md' : 'Import from Tasks.md';
  }

  if (status) {
    status.classList.toggle('hidden', !hasVisibleSummary);
    status.textContent = hasVisibleSummary ? formatImportSummaryText(state.importSummary) : '';
  }

  if (warnings) {
    warnings.innerHTML = '';
    const warningMessages = hasVisibleSummary && Array.isArray(state.importSummary.warnings)
      ? state.importSummary.warnings
      : [];

    warnings.classList.toggle('hidden', warningMessages.length === 0);
    for (const warningMessage of warningMessages) {
      const message = document.createElement('p');
      message.textContent = warningMessage;
      warnings.appendChild(message);
    }
  }
}

function setBoardSettingsObsidianStatus(message, isError = false) {
  const status = document.getElementById('boardSettingsObsidianStatus');
  if (!status) {
    return;
  }

  status.textContent = String(message || '');
  status.classList.toggle('board-settings-status-error', Boolean(isError));
}

async function generateCurrentBoardObsidianBase() {
  if (!window.boardRoot || !window.board || typeof window.board.generateObsidianBase !== 'function') {
    return null;
  }

  const result = await window.board.generateObsidianBase(window.boardRoot);
  if (result && result.ok) {
    if (!result.inVault) {
      setBoardSettingsObsidianStatus('Move this board into an Obsidian vault before generating a Base.', true);
      if (typeof showObsidianVaultRequiredModal === 'function') {
        showObsidianVaultRequiredModal({
          message: 'Generating an Obsidian Base only works when the current board folder is stored inside an Obsidian vault.',
        });
      }
      return result;
    }

    const cardCountText = Number.isFinite(Number(result.cardsUpdated))
      ? ` Prepared ${Number(result.cardsUpdated)} card${Number(result.cardsUpdated) === 1 ? '' : 's'}.`
      : '';
    const actionText = result.reason === 'UPDATED'
      ? 'Updated'
      : 'Generated';
    setBoardSettingsObsidianStatus(`${actionText} Signboard Board.base.${cardCountText}`);
  }
  return result;
}

async function openCurrentBoardObsidianBase() {
  if (!window.boardRoot || !window.board || typeof window.board.openObsidianBase !== 'function') {
    return null;
  }

  const result = await window.board.openObsidianBase(window.boardRoot);
  if (result && result.ok) {
    setBoardSettingsObsidianStatus('Opened Signboard Board.base.');
  } else if (result && result.error === 'NOT_IN_OBSIDIAN_VAULT') {
    setBoardSettingsObsidianStatus('Move this board into an Obsidian vault before opening the Base.', true);
    if (typeof showObsidianVaultRequiredModal === 'function') {
      showObsidianVaultRequiredModal({
        message: 'Opening an Obsidian Base only works when the current board folder is stored inside an Obsidian vault.',
      });
    }
  }
  return result;
}

async function runBoardImport(importer) {
  const state = getBoardLabelState();
  if (!window.boardRoot || state.importInProgress) {
    return;
  }

  const pickImportSources = getBoardImportPicker();
  const runImporter = getBoardImportRunner(importer);
  if (!pickImportSources || !runImporter) {
    return;
  }

  const boardInfo = getBoardRootInfo();
  const defaultPath = boardInfo ? formatBoardPickerParentPath(boardInfo.parentRoot) : undefined;

  await flushBoardSettingsSave();
  state.importInProgress = importer;
  renderBoardImportControls();

  let shouldRefreshBoard = false;

  try {
    const selections = await pickImportSources({ importer, defaultPath });
    if (!Array.isArray(selections) || selections.length === 0) {
      return;
    }

    let summary = null;
    if (importer === 'trello') {
      summary = await runImporter(window.boardRoot, selections[0].token);
    } else if (importer === 'tasksmd') {
      summary = await runImporter(window.boardRoot, selections.map((selection) => selection.token));
    } else {
      summary = await runImporter(window.boardRoot, selections.map((selection) => selection.token));
    }

    state.importSummary = summary;
    state.importSummaryBoardRoot = normalizeBoardPath(window.boardRoot);
    shouldRefreshBoard = true;
  } catch (error) {
    console.error(`Unable to import from ${importer}.`, error);
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(`Unable to import from ${importer}.\n\n${String(error?.message || error || 'Unknown error')}`);
    }
  } finally {
    state.importInProgress = '';
    renderBoardImportControls();
  }

  if (shouldRefreshBoard) {
    Promise.allSettled([
      ensureBoardLabelsLoaded(),
      renderBoard(),
    ]).then((results) => {
      for (const result of results) {
        if (result.status === 'rejected') {
          console.error(`Unable to refresh the board after importing from ${importer}.`, result.reason);
        }
      }
    });
  }
}

async function moveBoardDirectory(nextBoardRoot) {
  const boardInfo = getBoardRootInfo();
  const normalizedTargetRoot = normalizeBoardPath(nextBoardRoot);
  if (!boardInfo || !normalizedTargetRoot || normalizedTargetRoot === boardInfo.normalizedRoot) {
    return false;
  }

  await flushBoardSettingsSave();
  await window.board.moveList(boardInfo.normalizedRoot, normalizedTargetRoot);

  if (typeof replaceStoredBoardPath === 'function') {
    replaceStoredBoardPath(boardInfo.normalizedRoot, normalizedTargetRoot);
  }

  window.boardRoot = normalizedTargetRoot;
  if (typeof getPlannerState !== 'function' || !getPlannerState().cardContext) {
    setStoredActiveBoard(normalizedTargetRoot);
  }
  renderBoardTabs();
  await renderBoard();
  renderBoardGeneralSettingsControls();
  return true;
}

async function renameCurrentBoardDirectory(nextBoardNameRaw) {
  const boardInfo = getBoardRootInfo();
  if (!boardInfo) {
    return false;
  }

  const nextBoardName = sanitizeBoardDirectoryName(nextBoardNameRaw);
  if (!nextBoardName) {
    return false;
  }

  const nextBoardRoot = normalizeBoardPath(`${boardInfo.parentRoot}${nextBoardName}`);
  return moveBoardDirectory(nextBoardRoot);
}

async function moveCurrentBoardDirectory(nextParentDirectory) {
  const boardInfo = getBoardRootInfo();
  if (!boardInfo) {
    return false;
  }

  const normalizedParentDirectory = normalizeBoardPath(nextParentDirectory);
  if (!normalizedParentDirectory) {
    return false;
  }

  const nextBoardRoot = normalizeBoardPath(`${normalizedParentDirectory}${boardInfo.boardName}`);
  return moveBoardDirectory(nextBoardRoot);
}

async function duplicateCurrentBoardDirectory(boardNameRaw, destinationParentSelection) {
  const boardInfo = getBoardRootInfo();
  if (!boardInfo || !window.board || typeof window.board.duplicateBoard !== 'function') {
    return false;
  }

  const nextBoardName = sanitizeBoardDirectoryName(boardNameRaw);
  if (!nextBoardName) {
    return false;
  }

  const destinationParentDirectory = getDirectorySelectionPath(destinationParentSelection);
  if (!destinationParentDirectory || !destinationParentSelection || !destinationParentSelection.token) {
    return false;
  }

  await flushBoardSettingsSave();
  const result = await window.board.duplicateBoard(boardInfo.normalizedRoot, {
    boardName: nextBoardName,
    destinationParentToken: destinationParentSelection.token,
  });
  const duplicatedBoardRoot = normalizeBoardPath(result && result.boardRoot);
  if (!duplicatedBoardRoot) {
    return false;
  }

  if (typeof ensureBoardInTabs === 'function') {
    ensureBoardInTabs(duplicatedBoardRoot);
  }

  await openBoard(duplicatedBoardRoot);
  if (typeof announceSignboardStatus === 'function') {
    announceSignboardStatus(`Duplicated board: ${nextBoardName}.`);
  }
  return true;
}

function openBoardSettingsModal(options = {}) {
  const modal = document.getElementById('modalBoardSettings');
  if (!modal) {
    return;
  }

  const panel = typeof options === 'string'
    ? options
    : String(options.panel || 'app');
  const initialFocus = options && typeof options === 'object' && options.initialFocus
    ? options.initialFocus
    : (panel === 'labels' ? '#boardSettingsNavLabels' : `#${getBoardSettingsNavButtonId(panel)}`);

  closeBoardLabelFilterPopover();
  closeCardLabelPopover();
  renderBoardSettingsLabels();
  renderBoardThemeSettingsControls();
  renderBoardGeneralSettingsControls();
  renderBoardWorkflowSettingsControls();
  renderBoardExternalPublishedCalendarSettingsControls();
  renderAppSettingsControls();
  renderBoardImportControls();
  setActiveBoardSettingsPanel(panel);
  if (typeof setAccessibleModalVisible === 'function') {
    setAccessibleModalVisible(modal, true, {
      display: 'block',
      initialFocus,
      labelledBy: 'boardSettingsTitle',
    });
  } else {
    modal.style.display = 'block';
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
  }

  if (typeof setBoardInteractive === 'function') {
    setBoardInteractive(false);
  }
}

async function closeBoardSettingsModal() {
  const modal = document.getElementById('modalBoardSettings');
  if (!modal || modal.style.display !== 'block') {
    return;
  }

  boardColorSchemePicker.close();
  await flushBoardSettingsSave();
  if (typeof flushAppSettingsSave === 'function') await flushAppSettingsSave();
  if (typeof setAccessibleModalVisible === 'function') {
    setAccessibleModalVisible(modal, false);
  } else {
    modal.style.display = 'none';
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
  }

  if (typeof setBoardInteractive === 'function') {
    setBoardInteractive(true);
  }
  if (typeof restorePlannerCardContext === 'function' && await restorePlannerCardContext()) {
    await renderBoard();
    if (isPlannerOpen()) await renderPlannerView();
  }
}

function isBoardSettingsModalOpen() {
  const modal = document.getElementById('modalBoardSettings');
  return Boolean(modal && modal.style.display === 'block');
}

function renderBoardSettingsActionState() {
  const openSettingsButton = document.getElementById('openBoardSettings');
  if (!openSettingsButton) {
    return;
  }

  const shortcutHint = getShortcutHintText('boardSettings');
  openSettingsButton.setAttribute('title', `Open settings (${shortcutHint})`);
  openSettingsButton.setAttribute('aria-label', 'Open settings');
  openSettingsButton.setAttribute('aria-keyshortcuts', getShortcutAriaKeyshortcuts('boardSettings'));
}

function resetBoardLabelFilter() {
  const state = getBoardLabelState();
  state.filterIds = [];
  state.activeDateFilter = BOARD_DATE_FILTER_NONE;
}

function formatBoardPickerParentPath(parentRoot) {
  const normalized = String(parentRoot || '').trim();
  if (!normalized) {
    return undefined;
  }
  if (/^[A-Za-z]:\/+$/.test(normalized)) {
    return `${normalized.slice(0, 2)}/`;
  }
  if (/^\/+$/.test(normalized)) {
    return '/';
  }
  return normalized.replace(/\/+$/, '');
}

let boardLabelsLoadRequestId = 0;

async function ensureBoardLabelsLoaded(options = {}) {
  boardLabelsLoadRequestId += 1;
  const requestId = boardLabelsLoadRequestId;
  const requestedBoardRoot = typeof normalizeBoardPath === 'function'
    ? normalizeBoardPath(options && options.boardRoot ? options.boardRoot : window.boardRoot)
    : String((options && options.boardRoot) || window.boardRoot || '');
  const settingsModalOpen = typeof isBoardSettingsModalOpen === 'function' && isBoardSettingsModalOpen();

  if (!requestedBoardRoot) {
    const state = getBoardLabelState();
    state.importSummaryBoardRoot = '';
    resetBoardLabelFilter();
    setBoardLabels([]);
    setBoardWorkflowSettings({});
    setBoardExternalPublishedCalendarSettings({});
    applyColorSchemeById('light', { renderControls: false });
    renderBoardLabelFilterButton();
    renderBoardLabelFilterPopover();
    if (settingsModalOpen) {
      renderBoardThemeSettingsControls();
      renderBoardGeneralSettingsControls();
      renderBoardWorkflowSettingsControls();
      renderBoardExternalPublishedCalendarSettingsControls();
      renderAppSettingsControls();
      renderBoardImportControls();
    }
    return;
  }

  const settings = options && options.preloadedSettings && typeof options.preloadedSettings === 'object'
    ? options.preloadedSettings
    : await window.board.readBoardSettings(requestedBoardRoot);

  const currentBoardRoot = typeof normalizeBoardPath === 'function'
    ? normalizeBoardPath(window.boardRoot)
    : String(window.boardRoot || '');
  if (requestId !== boardLabelsLoadRequestId || currentBoardRoot !== requestedBoardRoot) {
    return;
  }

  setBoardLabels(settings.labels || []);
  setBoardWorkflowSettings(settings.workflow || {});
  setBoardExternalPublishedCalendarSettings(settings.externalPublishedCalendar || {});
  const loadedSchemeId = settings.colorScheme || '';
  if (loadedSchemeId && getColorSchemeById(loadedSchemeId)) {
    applyColorSchemeById(loadedSchemeId, { renderControls: false });
  } else {
    applyDerivedBoardThemes(settings.themeOverrides || {}, { renderControls: false });
  }
  renderBoardLabelFilterButton();
  renderBoardLabelFilterPopover();
  if (settingsModalOpen) {
    renderBoardThemeSettingsControls();
    renderBoardGeneralSettingsControls();
    renderBoardWorkflowSettingsControls();
    renderBoardExternalPublishedCalendarSettingsControls();
    renderAppSettingsControls();
    renderBoardImportControls();
  }
}

function closeAllLabelPopovers() {
  closeBoardLabelFilterPopover();
  closeCardLabelPopover();
  if (typeof closeBoardMenuPopover === 'function') {
    closeBoardMenuPopover();
  }
  if (typeof closeBoardViewPopover === 'function') {
    closeBoardViewPopover();
  }
  if (typeof closeListActionsPopover === 'function') {
    closeListActionsPopover();
  }
}

function initializeBoardLabelControls() {
  const filterButton = document.getElementById('labelFilterButton');
  const filterSummaryButton = document.getElementById('boardFilterSummaryButton');
  const filterPopover = document.getElementById('labelFilterPopover');
  const openSettingsButton = document.getElementById('openBoardSettings');
  const closeSettingsButton = document.getElementById('boardSettingsClose');
  const settingsNavButtons = document.querySelectorAll('.board-settings-nav-button[data-settings-panel]');
  const addLabelButton = document.getElementById('btnAddBoardLabel');
  const renameBoardInput = document.getElementById('boardSettingsBoardNameInput');
  const renameBoardButton = document.getElementById('btnRenameBoard');
  const moveBoardButton = document.getElementById('btnMoveBoard');
  const duplicateBoardInput = document.getElementById('boardSettingsDuplicateNameInput');
  const duplicateBoardButton = document.getElementById('btnDuplicateBoard');
  const duplicateBoardStatus = document.getElementById('boardSettingsDuplicateStatus');
  const applyThemeToOpenBoardsButton = document.getElementById('btnApplyThemeColorsToOpenBoards');
  const notificationsToggle = document.getElementById('boardSettingsNotificationsToggle');
  const notificationsTimeInput = document.getElementById('boardSettingsNotificationsTime');
  const tooltipsToggle = document.getElementById('boardSettingsTooltipsToggle');
  const themeSourceSelect = document.getElementById('boardSettingsThemeSource');
  const quickAddShortcutInput = document.getElementById('boardSettingsQuickAddShortcut');
  const aiToggle = document.getElementById('boardSettingsAiToggle');
  const aiEnableButton = document.getElementById('btnEnableAiSmartActions');
  const aiOllamaUrlInput = document.getElementById('boardSettingsAiOllamaUrl');
  const aiOllamaModelSelect = document.getElementById('boardSettingsAiOllamaModel');
  const aiOllamaRefreshButton = document.getElementById('btnRefreshAiOllamaModels');
  const aiActionsList = document.getElementById('boardSettingsAiActionsList');
  const aiAddActionButton = document.getElementById('btnAddAiSmartCardAction');
  const externalCalendarToggle = document.getElementById('boardSettingsExternalCalendarToggle');
  const externalCalendarPortInput = document.getElementById('boardSettingsExternalCalendarPort');
  const externalCalendarCopyButton = document.getElementById('btnCopyExternalCalendarUrl');
  const externalCalendarIncludeToggle = document.getElementById('boardSettingsExternalCalendarIncludeToggle');
  const autoDetectCompletedListsToggle = document.getElementById('boardSettingsAutoDetectCompletedListsToggle');
  const generateObsidianBaseButton = document.getElementById('btnGenerateObsidianBase');
  const openObsidianBaseButton = document.getElementById('btnOpenObsidianBase');
  const importFromTrelloButton = document.getElementById('btnImportBoardFromTrello');
  const importFromObsidianButton = document.getElementById('btnImportBoardFromObsidian');
  const importFromTasksMdButton = document.getElementById('btnImportBoardFromTasksMd');

  renderBoardSettingsActionState();

  if (filterButton) {
    filterButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!filterPopover) {
        return;
      }
      closeCardLabelPopover();
      if (typeof closeCardDatePopover === 'function') {
        closeCardDatePopover();
      }
      if (typeof closeBoardViewPopover === 'function') {
        closeBoardViewPopover();
      }
      if (typeof closeListActionsPopover === 'function') {
        closeListActionsPopover();
      }
      renderBoardLabelFilterPopover();
      const isHidden = filterPopover.classList.contains('hidden');
      if (!isHidden) {
        closeBoardLabelFilterPopover();
        return;
      }

      filterPopover.setAttribute('role', 'group');
      filterPopover.setAttribute('aria-label', 'Card filters');
      filterPopover.classList.remove('hidden');
      filterPopover.setAttribute('aria-hidden', 'false');
      positionBoardLabelFilterPopover(filterButton, filterPopover);
      focusFirstLabelPopoverControl(filterPopover);
    });
  }

  if (filterSummaryButton) {
    filterSummaryButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await clearActiveBoardFilters();
      if (typeof closeBoardLabelFilterPopover === 'function') {
        closeBoardLabelFilterPopover();
      }
    });
  }

  if (filterPopover) {
    filterPopover.addEventListener('click', (event) => {
      event.stopPropagation();
    });
    filterPopover.addEventListener('keydown', (event) => {
      handleLabelPopoverKeyboard(event, {
        popover: filterPopover,
        close: closeBoardLabelFilterPopover,
        restoreFocusElement: filterButton,
      });
    });
  }

  if (openSettingsButton) {
    openSettingsButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!window.boardRoot) {
        return;
      }
      if (typeof closeBoardMenuPopover === 'function') {
        closeBoardMenuPopover();
      }
      if (typeof closeAllModals === 'function') {
        await closeAllModals({ key: 'Escape' });
      }
      await ensureBoardLabelsLoaded();
      openBoardSettingsModal();
    });
  }

  for (const navButton of settingsNavButtons) {
    navButton.setAttribute('role', 'tab');
    navButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const panelId = String(navButton.getAttribute('data-settings-panel') || '');
      setActiveBoardSettingsPanel(panelId);
    });
    navButton.addEventListener('keydown', handleBoardSettingsNavKeydown);
  }

  if (closeSettingsButton) {
    closeSettingsButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await closeBoardSettingsModal();
    });
  }

  if (addLabelButton) {
    addLabelButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      addBoardLabelDefinition();
    });
  }

  if (renameBoardButton) {
    renameBoardButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (renameBoardButton.disabled) {
        return;
      }

      renameBoardButton.disabled = true;
      try {
        const nextBoardName = renameBoardInput ? renameBoardInput.value : '';
        const renamed = await renameCurrentBoardDirectory(nextBoardName);
        if (!renamed) {
          renderBoardGeneralSettingsControls();
        }
      } catch (error) {
        console.error('Unable to rename board.', error);
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          window.alert(`Unable to rename board.\n\n${String(error?.message || error || 'Unknown error')}`);
        }
      } finally {
        renameBoardButton.disabled = false;
      }
    });
  }

  if (renameBoardInput) {
    renameBoardInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') {
        return;
      }

      event.preventDefault();
      if (renameBoardButton && !renameBoardButton.disabled) {
        renameBoardButton.click();
      }
    });
  }

  if (moveBoardButton) {
    moveBoardButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (!window.chooser || typeof window.chooser.pickDirectory !== 'function') {
        return;
      }

      if (moveBoardButton.disabled) {
        return;
      }

      const boardInfo = getBoardRootInfo();
      const defaultPath = boardInfo ? boardInfo.parentRoot.replace(/\/+$/, '') : undefined;

      moveBoardButton.disabled = true;
      try {
        const nextParentDirectorySelection = await window.chooser.pickDirectory({ defaultPath });
        const nextParentDirectory = getDirectorySelectionPath(nextParentDirectorySelection);
        if (!nextParentDirectory) {
          return;
        }

        await moveCurrentBoardDirectory(nextParentDirectory);
      } catch (error) {
        console.error('Unable to move board.', error);
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          window.alert(`Unable to move board.\n\n${String(error?.message || error || 'Unknown error')}`);
        }
      } finally {
        moveBoardButton.disabled = false;
      }
    });
  }

  if (duplicateBoardButton) {
    duplicateBoardButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (
        duplicateBoardButton.disabled ||
        !window.chooser ||
        typeof window.chooser.pickDirectory !== 'function'
      ) {
        return;
      }

      const boardInfo = getBoardRootInfo();
      const defaultPath = boardInfo ? boardInfo.parentRoot.replace(/\/+$/, '') : undefined;
      const duplicateName = duplicateBoardInput ? duplicateBoardInput.value : '';
      const sanitizedDuplicateName = sanitizeBoardDirectoryName(duplicateName);
      if (!sanitizedDuplicateName) {
        if (duplicateBoardStatus) {
          duplicateBoardStatus.textContent = 'Name required';
          duplicateBoardStatus.classList.add('is-warning');
        }
        return;
      }

      duplicateBoardButton.disabled = true;
      if (duplicateBoardStatus) {
        duplicateBoardStatus.textContent = 'Choose folder';
        duplicateBoardStatus.classList.remove('is-success', 'is-warning');
      }

      try {
        const destinationParentSelection = await window.chooser.pickDirectory({ defaultPath });
        const destinationParentDirectory = getDirectorySelectionPath(destinationParentSelection);
        if (!destinationParentDirectory) {
          if (duplicateBoardStatus) {
            duplicateBoardStatus.textContent = '';
          }
          return;
        }

        if (duplicateBoardStatus) {
          duplicateBoardStatus.textContent = 'Duplicating';
        }
        const duplicated = await duplicateCurrentBoardDirectory(sanitizedDuplicateName, destinationParentSelection);
        if (!duplicated && duplicateBoardStatus) {
          duplicateBoardStatus.textContent = 'Unable to duplicate';
          duplicateBoardStatus.classList.add('is-warning');
        }
      } catch (error) {
        console.error('Unable to duplicate board.', error);
        if (duplicateBoardStatus) {
          duplicateBoardStatus.textContent = 'Unable to duplicate';
          duplicateBoardStatus.classList.add('is-warning');
        }
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          window.alert(`Unable to duplicate board.\n\n${String(error?.message || error || 'Unknown error')}`);
        }
      } finally {
        duplicateBoardButton.disabled = false;
      }
    });
  }

  if (duplicateBoardInput) {
    duplicateBoardInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') {
        return;
      }

      event.preventDefault();
      if (duplicateBoardButton && !duplicateBoardButton.disabled) {
        duplicateBoardButton.click();
      }
    });
  }

  boardColorSchemePicker.initialize();

  if (applyThemeToOpenBoardsButton) {
    applyThemeToOpenBoardsButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await applyThemeOverridesToOpenBoards();
    });
  }

  if (notificationsToggle) {
    notificationsToggle.addEventListener('change', (event) => {
      const currentSettings = getBoardNotificationSettings();
      setBoardNotificationSettings({
        ...currentSettings,
        enabled: Boolean(event.target.checked),
      });
      renderAppSettingsControls();
      scheduleAppSettingsSave();
    });
  }

  if (tooltipsToggle) {
    tooltipsToggle.addEventListener('change', (event) => {
      setBoardTooltipsEnabled(Boolean(event.target.checked));
      renderAppSettingsControls();
      scheduleAppSettingsSave();
    });
  }

  if (themeSourceSelect) {
    themeSourceSelect.addEventListener('change', async (event) => {
      const themeSource = event.target.value;
      if (typeof setAppAppearanceSettings !== 'function') {
        return;
      }

      setAppAppearanceSettings({ ...getAppAppearanceSettings(), themeSource });
      scheduleAppSettingsSave();

      const shouldRender = typeof waitForNativeSelectChangeToSettle !== 'function' ||
        await waitForNativeSelectChangeToSettle(themeSourceSelect, themeSource);
      if (!shouldRender) {
        return;
      }

      if (typeof applyConfiguredAppTheme === 'function') {
        await applyConfiguredAppTheme({ renderBoard: true });
      }
      renderAppSettingsControls();
    });
  }

  if (notificationsTimeInput) {
    notificationsTimeInput.addEventListener('change', (event) => {
      const currentSettings = getBoardNotificationSettings();
      setBoardNotificationSettings({
        ...currentSettings,
        time: normalizeNotificationTime(event.target.value),
      });
      renderAppSettingsControls();
      scheduleAppSettingsSave();
    });
  }

  if (quickAddShortcutInput) {
    quickAddShortcutInput.addEventListener('change', (event) => {
      if (typeof setAppQuickAddSettings !== 'function') {
        return;
      }

      setAppQuickAddSettings({
        globalShortcut: event.target.value,
      });
      renderAppSettingsControls();
      scheduleAppSettingsSave();
    });

    quickAddShortcutInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') {
        return;
      }

      event.preventDefault();
      quickAddShortcutInput.blur();
    });
  }

  if (aiToggle) {
    aiToggle.addEventListener('change', (event) => {
      if (typeof getAppAiSettings !== 'function' || typeof setAppAiSettings !== 'function') {
        return;
      }

      const currentSettings = getAppAiSettings();
      setAppAiSettings({
        ...currentSettings,
        enabled: Boolean(event.target.checked),
      });
      renderAppSettingsControls();
      scheduleAppSettingsSave();
      if (event.target.checked && typeof refreshAppAiOllamaModels === 'function') {
        refreshAppAiOllamaModels();
      } else if (!event.target.checked && typeof resetAppOllamaModelStatus === 'function') {
        resetAppOllamaModelStatus('Disabled');
        renderAppSettingsControls();
      }
    });
  }

  if (aiEnableButton) {
    aiEnableButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (aiToggle) {
        aiToggle.checked = true;
        aiToggle.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }

  if (aiOllamaUrlInput) {
    aiOllamaUrlInput.addEventListener('change', (event) => {
      if (typeof getAppAiSettings !== 'function' || typeof setAppAiSettings !== 'function') {
        return;
      }

      const currentSettings = getAppAiSettings();
      setAppAiSettings({
        ...currentSettings,
        ollama: {
          ...currentSettings.ollama,
          url: event.target.value,
        },
      });
      if (typeof resetAppOllamaModelStatus === 'function') {
        resetAppOllamaModelStatus('Not checked');
      }
      renderAppSettingsControls();
      scheduleAppSettingsSave();
      if (getAppAiSettings().enabled && typeof refreshAppAiOllamaModels === 'function') {
        refreshAppAiOllamaModels();
      }
    });

    aiOllamaUrlInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') {
        return;
      }

      event.preventDefault();
      aiOllamaUrlInput.blur();
    });
  }

  if (aiOllamaModelSelect) {
    aiOllamaModelSelect.addEventListener('change', async (event) => {
      const selectedModel = event.target.value;
      if (typeof getAppAiSettings !== 'function' || typeof setAppAiSettings !== 'function') {
        return;
      }

      const currentSettings = getAppAiSettings();
      setAppAiSettings({
        ...currentSettings,
        ollama: {
          ...currentSettings.ollama,
          model: selectedModel,
        },
      });

      const shouldRender = typeof waitForNativeSelectChangeToSettle !== 'function' ||
        await waitForNativeSelectChangeToSettle(aiOllamaModelSelect, selectedModel);
      scheduleAppSettingsSave();
      if (shouldRender) {
        renderAppSettingsControls();
      }
    });

    aiOllamaModelSelect.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') {
        return;
      }

      event.preventDefault();
      aiOllamaModelSelect.blur();
    });
  }

  if (aiOllamaRefreshButton) {
    aiOllamaRefreshButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof refreshAppAiOllamaModels === 'function') {
        refreshAppAiOllamaModels();
      }
    });
  }

  if (aiActionsList) {
    aiActionsList.addEventListener('change', (event) => {
      const target = event.target;
      if (!target || !target.dataset || !target.dataset.smartActionField || !target.dataset.actionId) {
        return;
      }

      if (typeof updateAppSmartCardAction !== 'function') {
        return;
      }

      updateAppSmartCardAction(target.dataset.actionId, {
        [target.dataset.smartActionField]: target.value,
      });
    });

    aiActionsList.addEventListener('click', (event) => {
      const target = event.target && typeof event.target.closest === 'function'
        ? event.target.closest('[data-smart-action-command][data-action-id]')
        : event.target;
      if (!target || !target.dataset || !target.dataset.smartActionCommand || !target.dataset.actionId) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      if (target.dataset.smartActionCommand === 'toggle-edit' && typeof toggleAppSmartCardActionExpanded === 'function') {
        toggleAppSmartCardActionExpanded(target.dataset.actionId);
      } else if (target.dataset.smartActionCommand === 'move-up' && typeof moveAppSmartCardAction === 'function') {
        moveAppSmartCardAction(target.dataset.actionId, 'up');
      } else if (target.dataset.smartActionCommand === 'move-down' && typeof moveAppSmartCardAction === 'function') {
        moveAppSmartCardAction(target.dataset.actionId, 'down');
      } else if (target.dataset.smartActionCommand === 'reset' && typeof resetAppSmartCardActionPrompt === 'function') {
        resetAppSmartCardActionPrompt(target.dataset.actionId);
      } else if (target.dataset.smartActionCommand === 'remove' && typeof removeAppSmartCardAction === 'function') {
        removeAppSmartCardAction(target.dataset.actionId);
      }
    });
  }

  if (aiAddActionButton) {
    aiAddActionButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof addAppSmartCardAction === 'function') {
        addAppSmartCardAction();
      }
    });
  }

  if (externalCalendarToggle) {
    externalCalendarToggle.addEventListener('change', (event) => {
      if (typeof setAppExternalPublishedCalendarSettings !== 'function') {
        return;
      }

      const currentSettings = getAppExternalPublishedCalendarSettings();
      setAppExternalPublishedCalendarSettings({
        ...currentSettings,
        enabled: Boolean(event.target.checked),
      });
      renderAppSettingsControls();
      scheduleAppSettingsSave();
    });
  }

  if (externalCalendarPortInput) {
    externalCalendarPortInput.addEventListener('change', (event) => {
      if (typeof setAppExternalPublishedCalendarSettings !== 'function') {
        return;
      }

      const currentSettings = getAppExternalPublishedCalendarSettings();
      setAppExternalPublishedCalendarSettings({
        ...currentSettings,
        port: event.target.value,
      });
      renderAppSettingsControls();
      scheduleAppSettingsSave();
    });

    externalCalendarPortInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') {
        return;
      }

      event.preventDefault();
      externalCalendarPortInput.blur();
    });
  }

  if (externalCalendarCopyButton) {
    externalCalendarCopyButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();

      const status = typeof getAppExternalPublishedCalendarStatus === 'function'
        ? getAppExternalPublishedCalendarStatus()
        : {};
      const url = String(status.url || '').trim();
      if (!url) {
        return;
      }

      try {
        if (window.electronAPI && typeof window.electronAPI.copyTextToClipboard === 'function') {
          await window.electronAPI.copyTextToClipboard(url);
        } else if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(url);
        }
      } catch (error) {
        console.error('Unable to copy External Published Calendar URL.', error);
      }
    });
  }

  if (externalCalendarIncludeToggle) {
    externalCalendarIncludeToggle.addEventListener('change', (event) => {
      updateBoardExternalPublishedCalendarInclude(Boolean(event.target.checked));
    });
  }

  if (autoDetectCompletedListsToggle) {
    autoDetectCompletedListsToggle.addEventListener('change', (event) => {
      updateBoardWorkflowAutoDetection(Boolean(event.target.checked));
    });
  }

  if (generateObsidianBaseButton) {
    generateObsidianBaseButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      generateObsidianBaseButton.disabled = true;
      setBoardSettingsObsidianStatus('Generating Base...');
      try {
        await generateCurrentBoardObsidianBase();
      } catch (error) {
        console.error('Unable to generate Obsidian Base.', error);
        setBoardSettingsObsidianStatus('Unable to generate Obsidian Base.', true);
      } finally {
        generateObsidianBaseButton.disabled = false;
      }
    });
  }

  if (openObsidianBaseButton) {
    openObsidianBaseButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      openObsidianBaseButton.disabled = true;
      setBoardSettingsObsidianStatus('Opening Base...');
      try {
        await openCurrentBoardObsidianBase();
      } catch (error) {
        console.error('Unable to open Obsidian Base.', error);
        setBoardSettingsObsidianStatus('Unable to open Obsidian Base.', true);
      } finally {
        openObsidianBaseButton.disabled = false;
      }
    });
  }

  if (importFromTrelloButton) {
    importFromTrelloButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await runBoardImport('trello');
    });
  }

  if (importFromObsidianButton) {
    importFromObsidianButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await runBoardImport('obsidian');
    });
  }

  if (importFromTasksMdButton) {
    importFromTasksMdButton.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await runBoardImport('tasksmd');
    });
  }

  renderBoardSettingsPanelState();
  renderBoardWorkflowSettingsControls();
  renderBoardImportControls();
}
