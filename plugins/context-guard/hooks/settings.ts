import manifest from '../.claude-plugin/plugin.json' with { type: 'json' };

export type GuardSettings = { capChars: number, agentCapChars: number, minimumSavingChars: number, daysKept: number };

type SettingKey = keyof typeof manifest.userConfig;

/** Claude Code exports each userConfig setting as CLAUDE_PLUGIN_OPTION_<KEY>; the default and the minimum come from the manifest. */
function settingOf(key: SettingKey, environment: Record<string, string | undefined>): number {
  const { default: defaultValue, min: minimum } = manifest.userConfig[key];
  const setValue = Number(environment[`CLAUDE_PLUGIN_OPTION_${key.toUpperCase()}`] || Number.NaN);
  return Number.isFinite(setValue) ? Math.max(Math.floor(setValue), minimum) : defaultValue;
}

export function readSettings(environment: Record<string, string | undefined>): GuardSettings {
  return {
    capChars: settingOf('cap_characters', environment),
    agentCapChars: settingOf('agent_cap_characters', environment),
    minimumSavingChars: settingOf('minimum_saving_characters', environment),
    daysKept: settingOf('days_kept', environment),
  };
}
