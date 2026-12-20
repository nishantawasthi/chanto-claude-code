export type GuardSettings = { capChars: number, agentCapChars: number, minimumSavingChars: number, daysKept: number };

type SettingRule = { variable: string, defaultValue: number, minimum: number };

// Kept equal to the userConfig defaults and bounds in plugin.json, which Claude Code exports as these variables.
const SETTING_RULES: Record<keyof GuardSettings, SettingRule> = {
  capChars: { variable: 'CLAUDE_PLUGIN_OPTION_CAP_CHARACTERS', defaultValue: 8000, minimum: 2000 },
  agentCapChars: { variable: 'CLAUDE_PLUGIN_OPTION_AGENT_CAP_CHARACTERS', defaultValue: 4000, minimum: 2000 },
  minimumSavingChars: { variable: 'CLAUDE_PLUGIN_OPTION_MINIMUM_SAVING_CHARACTERS', defaultValue: 2000, minimum: 0 },
  daysKept: { variable: 'CLAUDE_PLUGIN_OPTION_DAYS_KEPT', defaultValue: 7, minimum: 1 },
};

function settingOf({ variable, defaultValue, minimum }: SettingRule, environment: Record<string, string | undefined>): number {
  const setValue = Number(environment[variable] || Number.NaN);
  return Number.isFinite(setValue) ? Math.max(Math.floor(setValue), minimum) : defaultValue;
}

export function readSettings(environment: Record<string, string | undefined>): GuardSettings {
  return {
    capChars: settingOf(SETTING_RULES.capChars, environment),
    agentCapChars: settingOf(SETTING_RULES.agentCapChars, environment),
    minimumSavingChars: settingOf(SETTING_RULES.minimumSavingChars, environment),
    daysKept: settingOf(SETTING_RULES.daysKept, environment),
  };
}
