export const TEXT_FIELD_NAMES = ['result', 'stdout', 'stderr', 'error'] as const;

export type TextFieldName = (typeof TEXT_FIELD_NAMES)[number];

export type TextField = { name: TextFieldName, text: string };

export type ScriptOutcome = Record<string, unknown>;

/** The fields of a script outcome that hold text Claude reads; any other field passes unchanged. */
export function textFieldsOf(scriptOutcome: ScriptOutcome): TextField[] {
  return TEXT_FIELD_NAMES.flatMap(name => {
    const text = scriptOutcome[name];
    return typeof text === 'string' ? [{ name, text }] : [];
  });
}

export function totalLengthOf(fields: TextField[]): number {
  return fields.reduce((total, field) => total + field.text.length, 0);
}
