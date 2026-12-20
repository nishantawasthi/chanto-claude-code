// A file(...) call may hold one level of nested parentheses, such as file(path.join(folder, name)).
const FILE_TEXT_READ = /\bfile\((?:[^()]|\([^()]*\))*\)\.(?:text|lines)\(\)/;
// A cat whose output is not piped or redirected reaches the result whole.
const SHELL_CAT_READ = /\bcat\s+(?![<>])[^|>`\n]*(?:`|$)/m;

export const WHOLE_READ_NOTE = 'context-guard: this script reads a whole file. When the file may be long, read a part with file(path).slice(offset, limit), or find the lines with rg first.';

export function readsWholeFile(scriptCode: string): boolean {
  return FILE_TEXT_READ.test(scriptCode) || SHELL_CAT_READ.test(scriptCode);
}
