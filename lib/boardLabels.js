const fs = require('fs').promises;
const path = require('path');
const yaml = require('js-yaml');
const { atomicWriteFile } = require('./atomicFile');
const { withFileTransaction } = require('./fileTransaction');

const SETTINGS_FILE_NAME = 'board-settings.md';
const LEGACY_SETTINGS_FILE_NAME = 'labels.md';
const YAML_FRONTMATTER_REGEX = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---(\r?\n|$)/;

const DEFAULT_LABELS = Object.freeze([
  Object.freeze({
    id: 'label-1',
    name: 'Label 1',
    colorLight: '#22c55e',
    colorDark: '#16a34a',
  }),
  Object.freeze({
    id: 'label-2',
    name: 'Label 2',
    colorLight: '#3b82f6',
    colorDark: '#2563eb',
  }),
  Object.freeze({
    id: 'label-3',
    name: 'Label 3',
    colorLight: '#ef4444',
    colorDark: '#dc2626',
  }),
]);

const DEFAULT_THEME_BACKGROUNDS = Object.freeze({
  light: '#f7f8fa',
  dark: '#091102',
});
const DEFAULT_NOTIFICATION_SETTINGS = Object.freeze({
  enabled: false,
  time: '09:00',
});
const DEFAULT_TOOLTIPS_ENABLED = true;
const DEFAULT_WORKFLOW_SETTINGS = Object.freeze({
  autoDetectCompletedLists: true,
  completedListNames: Object.freeze([]),
  ignoredCompletedListNames: Object.freeze([]),
});
const DEFAULT_EXTERNAL_PUBLISHED_CALENDAR_SETTINGS = Object.freeze({
  include: true,
});
const DEFAULT_OBSIDIAN_BASE_SETTINGS = Object.freeze({
  managedHash: '',
  updatedAt: '',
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

const FALLBACK_LIGHT = '#3b82f6';
const FALLBACK_DARK = '#2563eb';

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cloneDefaultLabels() {
  return DEFAULT_LABELS.map((label) => ({ ...label }));
}

function normalizeHexColor(value, fallback) {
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

function createUniqueId(rawId, index, seenIds) {
  const baseId = String(rawId || '').trim() || `label-${index + 1}`;
  let candidate = baseId;
  let suffix = 2;

  while (seenIds.has(candidate)) {
    candidate = `${baseId}-${suffix}`;
    suffix += 1;
  }

  seenIds.add(candidate);
  return candidate;
}

function normalizeLabel(rawLabel, index, seenIds) {
  const source = isObject(rawLabel) ? rawLabel : {};
  const id = createUniqueId(source.id, index, seenIds);
  const fallbackName = `Label ${index + 1}`;
  const name = String(source.name || '').trim() || fallbackName;

  return {
    id,
    name,
    colorLight: normalizeHexColor(source.colorLight, FALLBACK_LIGHT),
    colorDark: normalizeHexColor(source.colorDark, FALLBACK_DARK),
  };
}

function normalizeLabels(rawLabels) {
  if (!Array.isArray(rawLabels)) {
    return cloneDefaultLabels();
  }

  const seenIds = new Set();
  const normalized = rawLabels
    .map((label, index) => normalizeLabel(label, index, seenIds))
    .filter((label) => label.id.length > 0);

  if (normalized.length === 0) {
    return cloneDefaultLabels();
  }

  return normalized;
}

function normalizeThemeModeOverride(rawModeOverrides) {
  const source = isObject(rawModeOverrides) ? rawModeOverrides : {};
  const boardBackground = normalizeHexColor(source.boardBackground, '');
  if (!boardBackground) {
    return {};
  }

  return {
    boardBackground,
  };
}

function normalizeThemeOverrides(rawThemeOverrides) {
  const source = isObject(rawThemeOverrides) ? rawThemeOverrides : {};

  return {
    light: normalizeThemeModeOverride(source.light),
    dark: normalizeThemeModeOverride(source.dark),
  };
}

function normalizeNotificationTime(value) {
  const candidate = String(value || '').trim();
  if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(candidate)) {
    return candidate;
  }

  return DEFAULT_NOTIFICATION_SETTINGS.time;
}

function normalizeNotificationSettings(rawNotificationSettings) {
  const source = isObject(rawNotificationSettings) ? rawNotificationSettings : {};
  return {
    enabled: source.enabled === true,
    time: normalizeNotificationTime(source.time),
  };
}

function normalizeTooltipsEnabled(value) {
  return value === false ? false : DEFAULT_TOOLTIPS_ENABLED;
}

function getBoardListDisplayNameFromDirectory(listName) {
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

function normalizeWorkflowListName(value) {
  return String(value || '').trim();
}

function normalizeWorkflowListIdentity(value) {
  return normalizeWorkflowListName(value).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

function normalizeWorkflowDetectionKey(value) {
  return getBoardListDisplayNameFromDirectory(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isAutoDetectedCompletedListName(listName) {
  const key = normalizeWorkflowDetectionKey(listName);
  return AUTO_COMPLETED_LIST_NAME_KEYS.includes(key);
}

function normalizeWorkflowListNames(rawListNames) {
  const values = Array.isArray(rawListNames) ? rawListNames : [];
  const seen = new Set();
  const normalized = [];

  for (const rawName of values) {
    const name = normalizeWorkflowListName(rawName);
    const identity = normalizeWorkflowListIdentity(name);
    if (!name || !identity || seen.has(identity)) {
      continue;
    }

    seen.add(identity);
    normalized.push(name);
  }

  return normalized;
}

function normalizeWorkflowSettings(rawWorkflowSettings) {
  const source = isObject(rawWorkflowSettings) ? rawWorkflowSettings : {};
  return {
    autoDetectCompletedLists: source.autoDetectCompletedLists === false ? false : DEFAULT_WORKFLOW_SETTINGS.autoDetectCompletedLists,
    completedListNames: normalizeWorkflowListNames(source.completedListNames || source.completedLists),
    ignoredCompletedListNames: normalizeWorkflowListNames(source.ignoredCompletedListNames),
  };
}

function normalizeExternalPublishedCalendarSettings(rawCalendarSettings) {
  const source = isObject(rawCalendarSettings) ? rawCalendarSettings : {};
  return {
    include: source.include === false ? false : DEFAULT_EXTERNAL_PUBLISHED_CALENDAR_SETTINGS.include,
  };
}

function normalizeObsidianBaseSettings(rawObsidianBaseSettings) {
  const source = isObject(rawObsidianBaseSettings) ? rawObsidianBaseSettings : {};
  const rawManagedHash = String(source.managedHash || '').trim();
  const managedHash = /^[a-f0-9]{64}$/i.test(rawManagedHash) ? rawManagedHash.toLowerCase() : '';
  const updatedAt = managedHash ? String(source.updatedAt || '').trim() : '';

  return {
    managedHash,
    updatedAt,
  };
}

function cloneWorkflowSettings(workflowSettings) {
  const normalized = normalizeWorkflowSettings(workflowSettings);
  return {
    autoDetectCompletedLists: normalized.autoDetectCompletedLists,
    completedListNames: normalized.completedListNames.slice(),
    ignoredCompletedListNames: normalized.ignoredCompletedListNames.slice(),
  };
}

function cloneExternalPublishedCalendarSettings(calendarSettings) {
  const normalized = normalizeExternalPublishedCalendarSettings(calendarSettings);
  return {
    include: normalized.include,
  };
}

function cloneObsidianBaseSettings(obsidianBaseSettings) {
  const normalized = normalizeObsidianBaseSettings(obsidianBaseSettings);
  return {
    managedHash: normalized.managedHash,
    updatedAt: normalized.updatedAt,
  };
}

function workflowSettingsHasValues(workflowSettings) {
  const normalized = normalizeWorkflowSettings(workflowSettings);
  return (
    normalized.autoDetectCompletedLists !== DEFAULT_WORKFLOW_SETTINGS.autoDetectCompletedLists ||
    normalized.completedListNames.length > 0 ||
    normalized.ignoredCompletedListNames.length > 0
  );
}

function externalPublishedCalendarSettingsHasValues(calendarSettings) {
  const normalized = normalizeExternalPublishedCalendarSettings(calendarSettings);
  return normalized.include !== DEFAULT_EXTERNAL_PUBLISHED_CALENDAR_SETTINGS.include;
}

function obsidianBaseSettingsHasValues(obsidianBaseSettings) {
  const normalized = normalizeObsidianBaseSettings(obsidianBaseSettings);
  return Boolean(normalized.managedHash || normalized.updatedAt);
}

function isCompletedListByWorkflow(listName, workflowSettings) {
  const normalized = normalizeWorkflowSettings(workflowSettings);
  const identity = normalizeWorkflowListIdentity(listName);
  if (!identity) {
    return false;
  }

  const completedListNames = new Set(normalized.completedListNames.map(normalizeWorkflowListIdentity));
  if (completedListNames.has(identity)) {
    return true;
  }

  const ignoredCompletedListNames = new Set(normalized.ignoredCompletedListNames.map(normalizeWorkflowListIdentity));
  if (ignoredCompletedListNames.has(identity)) {
    return false;
  }

  return normalized.autoDetectCompletedLists && isAutoDetectedCompletedListName(listName);
}

function cloneThemeOverrides(themeOverrides) {
  const source = isObject(themeOverrides) ? themeOverrides : {};
  const normalized = normalizeThemeOverrides(source);
  return {
    light: { ...normalized.light },
    dark: { ...normalized.dark },
  };
}

function cloneNotificationSettings(notificationSettings) {
  const normalized = normalizeNotificationSettings(notificationSettings);
  return {
    enabled: normalized.enabled,
    time: normalized.time,
  };
}

function themeModeOverridesHasValues(modeOverrides) {
  return isObject(modeOverrides) && typeof modeOverrides.boardBackground === 'string' && modeOverrides.boardBackground.length > 0;
}

function themeOverridesHasValues(themeOverrides) {
  return Boolean(
    themeModeOverridesHasValues(themeOverrides.light) ||
    themeModeOverridesHasValues(themeOverrides.dark),
  );
}

function parseBoardSettingsWithStatus(rawContent) {
  const cleanContent = String(rawContent || '').replace(/^\uFEFF/, '');
  const match = cleanContent.match(YAML_FRONTMATTER_REGEX);
  if (!match) {
    return { parsed: {}, hadParseError: Boolean(cleanContent.trim()) };
  }

  const yamlSource = match[1] || '';
  if (!yamlSource.trim()) {
    return { parsed: {}, hadParseError: false };
  }

  try {
    const parsed = yaml.load(yamlSource, { schema: yaml.JSON_SCHEMA });
    return { parsed: isObject(parsed) ? parsed : {}, hadParseError: false };
  } catch (error) {
    return { parsed: {}, hadParseError: true, error };
  }
}

function parseBoardSettings(rawContent) {
  return parseBoardSettingsWithStatus(rawContent).parsed;
}

function normalizeBoardSettings(rawSettings = {}) {
  const source = isObject(rawSettings) ? rawSettings : {};
  return {
    labels: normalizeLabels(source.labels),
    colorScheme: typeof source.colorScheme === 'string' ? source.colorScheme : '',
    themeOverrides: normalizeThemeOverrides(source.themeOverrides),
    workflow: normalizeWorkflowSettings(source.workflow),
    externalPublishedCalendar: normalizeExternalPublishedCalendarSettings(source.externalPublishedCalendar),
    obsidianBase: normalizeObsidianBaseSettings(source.obsidianBase),
  };
}

function serializeBoardSettings(settings) {
  const normalized = normalizeBoardSettings(settings);
  const serializable = {
    labels: normalized.labels,
  };

  if (normalized.colorScheme) {
    serializable.colorScheme = normalized.colorScheme;
  }

  if (themeOverridesHasValues(normalized.themeOverrides)) {
    serializable.themeOverrides = {};
    if (themeModeOverridesHasValues(normalized.themeOverrides.light)) {
      serializable.themeOverrides.light = { ...normalized.themeOverrides.light };
    }
    if (themeModeOverridesHasValues(normalized.themeOverrides.dark)) {
      serializable.themeOverrides.dark = { ...normalized.themeOverrides.dark };
    }
  }

  if (workflowSettingsHasValues(normalized.workflow)) {
    serializable.workflow = {
      autoDetectCompletedLists: normalized.workflow.autoDetectCompletedLists,
    };
    if (normalized.workflow.completedListNames.length > 0) {
      serializable.workflow.completedListNames = normalized.workflow.completedListNames.slice();
    }
    if (normalized.workflow.ignoredCompletedListNames.length > 0) {
      serializable.workflow.ignoredCompletedListNames = normalized.workflow.ignoredCompletedListNames.slice();
    }
  }

  if (externalPublishedCalendarSettingsHasValues(normalized.externalPublishedCalendar)) {
    serializable.externalPublishedCalendar = {
      include: normalized.externalPublishedCalendar.include,
    };
  }

  if (obsidianBaseSettingsHasValues(normalized.obsidianBase)) {
    serializable.obsidianBase = {
      managedHash: normalized.obsidianBase.managedHash,
    };
    if (normalized.obsidianBase.updatedAt) {
      serializable.obsidianBase.updatedAt = normalized.obsidianBase.updatedAt;
    }
  }

  const yamlText = yaml.dump(serializable, {
    schema: yaml.JSON_SCHEMA,
    lineWidth: -1,
    noRefs: true,
    noCompatMode: true,
    sortKeys: false,
  });

  return `---\n${yamlText}---\n`;
}

function getPrimarySettingsPath(boardRoot) {
  return path.join(boardRoot, SETTINGS_FILE_NAME);
}

function areLabelCollectionsEqual(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
    return false;
  }

  return left.every((label, index) => {
    const other = right[index];
    return (
      label.id === other.id &&
      label.name === other.name &&
      label.colorLight === other.colorLight &&
      label.colorDark === other.colorDark
    );
  });
}

function areThemeModeOverridesEqual(left, right) {
  const leftMode = isObject(left) ? left : {};
  const rightMode = isObject(right) ? right : {};
  return String(leftMode.boardBackground || '') === String(rightMode.boardBackground || '');
}

function areThemeOverridesEqual(left, right) {
  const leftOverrides = normalizeThemeOverrides(left);
  const rightOverrides = normalizeThemeOverrides(right);
  return (
    areThemeModeOverridesEqual(leftOverrides.light, rightOverrides.light) &&
    areThemeModeOverridesEqual(leftOverrides.dark, rightOverrides.dark)
  );
}

function areNotificationSettingsEqual(left, right) {
  const leftNotifications = normalizeNotificationSettings(left);
  const rightNotifications = normalizeNotificationSettings(right);
  return (
    leftNotifications.enabled === rightNotifications.enabled &&
    leftNotifications.time === rightNotifications.time
  );
}

function areTooltipsEnabledEqual(left, right) {
  return normalizeTooltipsEnabled(left) === normalizeTooltipsEnabled(right);
}

function areWorkflowSettingsEqual(left, right) {
  const leftWorkflow = normalizeWorkflowSettings(left);
  const rightWorkflow = normalizeWorkflowSettings(right);
  return (
    leftWorkflow.autoDetectCompletedLists === rightWorkflow.autoDetectCompletedLists &&
    JSON.stringify(leftWorkflow.completedListNames) === JSON.stringify(rightWorkflow.completedListNames) &&
    JSON.stringify(leftWorkflow.ignoredCompletedListNames) === JSON.stringify(rightWorkflow.ignoredCompletedListNames)
  );
}

function areExternalPublishedCalendarSettingsEqual(left, right) {
  const leftSettings = normalizeExternalPublishedCalendarSettings(left);
  const rightSettings = normalizeExternalPublishedCalendarSettings(right);
  return leftSettings.include === rightSettings.include;
}

function areObsidianBaseSettingsEqual(left, right) {
  const leftSettings = normalizeObsidianBaseSettings(left);
  const rightSettings = normalizeObsidianBaseSettings(right);
  return (
    leftSettings.managedHash === rightSettings.managedHash &&
    leftSettings.updatedAt === rightSettings.updatedAt
  );
}

function hasLegacyAppSettings(parsedSettings) {
  return Boolean(
    parsedSettings &&
    typeof parsedSettings === 'object' &&
    (
      Object.prototype.hasOwnProperty.call(parsedSettings, 'notifications') ||
      Object.prototype.hasOwnProperty.call(parsedSettings, 'tooltipsEnabled')
    )
  );
}

async function loadExistingBoardSettings(boardRoot) {
  const primaryPath = getPrimarySettingsPath(boardRoot);

  try {
    const raw = await fs.readFile(primaryPath, 'utf8');
    return { raw, sourcePath: primaryPath };
  } catch (error) {
    if (error && error.code !== 'ENOENT') {
      throw error;
    }
  }

  const legacyPath = path.join(boardRoot, LEGACY_SETTINGS_FILE_NAME);
  try {
    const raw = await fs.readFile(legacyPath, 'utf8');
    return { raw, sourcePath: legacyPath };
  } catch (error) {
    if (error && error.code !== 'ENOENT') {
      throw error;
    }
  }

  return null;
}

async function writeBoardSettings(boardRoot, settings) {
  const primaryPath = getPrimarySettingsPath(boardRoot);
  const normalized = normalizeBoardSettings(settings);
  const serialized = serializeBoardSettings(normalized);

  await atomicWriteFile(primaryPath, serialized, 'utf8');

  return {
    settingsPath: primaryPath,
    ...normalized,
  };
}

async function readBoardSettings(boardRoot, options = {}) {
  const ensureFile = options.ensureFile !== false;
  const primaryPath = getPrimarySettingsPath(boardRoot);
  const existing = await loadExistingBoardSettings(boardRoot);

  if (!existing) {
    const defaults = normalizeBoardSettings({});
    if (ensureFile) {
      return writeBoardSettings(boardRoot, defaults);
    }

    return {
      settingsPath: primaryPath,
      ...defaults,
    };
  }

  const { parsed, hadParseError } = parseBoardSettingsWithStatus(existing.raw);
  const normalized = normalizeBoardSettings(parsed);

  if (ensureFile && !hadParseError) {
    const shouldRewrite =
      existing.sourcePath !== primaryPath ||
      !areLabelCollectionsEqual(parsed.labels, normalized.labels) ||
      !areThemeOverridesEqual(parsed.themeOverrides, normalized.themeOverrides) ||
      !areWorkflowSettingsEqual(parsed.workflow, normalized.workflow) ||
      !areExternalPublishedCalendarSettingsEqual(parsed.externalPublishedCalendar, normalized.externalPublishedCalendar) ||
      !areObsidianBaseSettingsEqual(parsed.obsidianBase, normalized.obsidianBase) ||
      hasLegacyAppSettings(parsed);

    if (shouldRewrite) {
      return writeBoardSettings(boardRoot, normalized);
    }
  }

  return {
    settingsPath: primaryPath,
    ...normalized,
  };
}

async function readBoardSettingsForMutation(boardRoot) {
  const existing = await loadExistingBoardSettings(boardRoot);
  if (!existing) {
    return {
      settingsPath: getPrimarySettingsPath(boardRoot),
      ...normalizeBoardSettings({}),
    };
  }

  const { parsed, hadParseError, error } = parseBoardSettingsWithStatus(existing.raw);
  if (hadParseError) {
    throw new Error(
      `Failed to parse ${path.basename(existing.sourcePath)}: ${error && error.message ? error.message : 'invalid frontmatter'}`,
    );
  }

  return {
    settingsPath: getPrimarySettingsPath(boardRoot),
    ...normalizeBoardSettings(parsed),
  };
}

async function updateBoardLabels(boardRoot, labels = []) {
  return withFileTransaction(getPrimarySettingsPath(boardRoot), async () => {
    const current = await readBoardSettingsForMutation(boardRoot);
    const nextSettings = {
      ...current,
      labels,
    };

    return writeBoardSettings(boardRoot, nextSettings);
  });
}

async function updateBoardThemeOverrides(boardRoot, themeOverrides = {}) {
  return withFileTransaction(getPrimarySettingsPath(boardRoot), async () => {
    const current = await readBoardSettingsForMutation(boardRoot);
    const nextSettings = {
      ...current,
      themeOverrides: cloneThemeOverrides(themeOverrides),
    };

    return writeBoardSettings(boardRoot, nextSettings);
  });
}

async function updateBoardSettings(boardRoot, partialSettings = {}) {
  return withFileTransaction(getPrimarySettingsPath(boardRoot), async () => {
    const current = await readBoardSettingsForMutation(boardRoot);
    const nextSettings = {
      ...current,
      ...partialSettings,
    };

    if ('labels' in partialSettings) {
      nextSettings.labels = partialSettings.labels;
    }

    if ('colorScheme' in partialSettings) {
      nextSettings.colorScheme = typeof partialSettings.colorScheme === 'string'
        ? partialSettings.colorScheme
        : '';
    }

    if ('themeOverrides' in partialSettings) {
      nextSettings.themeOverrides = cloneThemeOverrides(partialSettings.themeOverrides);
    }

    if ('workflow' in partialSettings) {
      nextSettings.workflow = cloneWorkflowSettings(partialSettings.workflow);
    }

    if ('externalPublishedCalendar' in partialSettings) {
      nextSettings.externalPublishedCalendar = cloneExternalPublishedCalendarSettings(partialSettings.externalPublishedCalendar);
    }

    if ('obsidianBase' in partialSettings) {
      nextSettings.obsidianBase = cloneObsidianBaseSettings(partialSettings.obsidianBase);
    }

    return writeBoardSettings(boardRoot, nextSettings);
  });
}

async function readLegacyBoardAppSettings(boardRoot) {
  const existing = await loadExistingBoardSettings(boardRoot);
  if (!existing) {
    return {
      notifications: cloneNotificationSettings(DEFAULT_NOTIFICATION_SETTINGS),
      tooltipsEnabled: DEFAULT_TOOLTIPS_ENABLED,
      hasLegacyAppSettings: false,
    };
  }

  const parsed = parseBoardSettings(existing.raw);
  return {
    notifications: cloneNotificationSettings(parsed.notifications),
    tooltipsEnabled: normalizeTooltipsEnabled(parsed.tooltipsEnabled),
    hasLegacyAppSettings: hasLegacyAppSettings(parsed),
  };
}

function cardMatchesLabelFilter(cardLabelIds = [], selectedLabelIds = []) {
  if (!Array.isArray(selectedLabelIds) || selectedLabelIds.length === 0) {
    return true;
  }

  if (!Array.isArray(cardLabelIds) || cardLabelIds.length === 0) {
    return false;
  }

  const selected = new Set(selectedLabelIds.map((id) => String(id).trim()).filter(Boolean));
  if (selected.size === 0) {
    return true;
  }

  return cardLabelIds.some((id) => selected.has(String(id).trim()));
}

module.exports = {
  SETTINGS_FILE_NAME,
  DEFAULT_LABELS: cloneDefaultLabels,
  DEFAULT_THEME_BACKGROUNDS: () => ({ ...DEFAULT_THEME_BACKGROUNDS }),
  normalizeBoardSettings,
  readBoardSettings,
  writeBoardSettings,
  updateBoardLabels,
  updateBoardThemeOverrides,
  updateBoardSettings,
  readLegacyBoardAppSettings,
  cardMatchesLabelFilter,
  normalizeExternalPublishedCalendarSettings,
  normalizeWorkflowSettings,
  isAutoDetectedCompletedListName,
  isCompletedListByWorkflow,
};
