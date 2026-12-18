import { allocateBudgets } from './budget.ts';
import { cutField } from './cut-field.ts';
import { totalLengthOf } from './text-fields.ts';
import type { TextField, TextFieldName } from './text-fields.ts';

const OUTLINE_MAX_CHARS = 1000;

export const SAVED_SECTION_PREFIX = '=== context-guard saved ';

export type CapLimits = { capChars: number, minimumSavingChars: number };

export type CappedResult = {
  cappedTexts: Partial<Record<TextFieldName, string>>,
  savedFileText: string,
  charactersBefore: number,
  charactersAfter: number,
};

type BudgetedField = TextField & { budgetChars: number };

type SavedSection = { field: BudgetedField, firstLineInFile: number, text: string };

function sectionHeaderOf(field: TextField): string {
  return `${SAVED_SECTION_PREFIX}${field.name}, ${field.text.length} characters ===`;
}

function savedSectionsOf(cutFields: BudgetedField[]): SavedSection[] {
  let headerLine = 1;

  return cutFields.map(field => {
    const section = { field, firstLineInFile: headerLine + 1, text: `${sectionHeaderOf(field)}\n${field.text}\n` };
    headerLine += field.text.split('\n').length + 1;
    return section;
  });
}

/** Cuts the text fields to share capChars, or returns undefined when the cut would save less than minimumSavingChars. */
export function capTextFields(fields: TextField[], { capChars, minimumSavingChars }: CapLimits, savedFilePath: string): CappedResult | undefined {
  const charactersBefore = totalLengthOf(fields);
  const isWorthCapping = charactersBefore > capChars && charactersBefore - capChars >= minimumSavingChars;
  if (!isWorthCapping) return undefined;

  const budgets = allocateBudgets(fields.map(field => field.text.length), capChars);
  const cutFields = fields.flatMap((field, index) => (budgets[index] < field.text.length ? [{ ...field, budgetChars: budgets[index] }] : []));
  const sections = savedSectionsOf(cutFields);

  const cappedTexts = Object.fromEntries(sections.map(({ field, firstLineInFile }) => [field.name, cutField({
    fieldName: field.name,
    text: field.text,
    budgetChars: field.budgetChars,
    outlineLimitChars: Math.floor((OUTLINE_MAX_CHARS * field.budgetChars) / capChars),
    firstLineInFile,
    savedFilePath,
  })]));
  const charactersAfter = fields.reduce((total, field) => total + (cappedTexts[field.name] ?? field.text).length, 0);

  return { cappedTexts, savedFileText: sections.map(section => section.text).join(''), charactersBefore, charactersAfter };
}
