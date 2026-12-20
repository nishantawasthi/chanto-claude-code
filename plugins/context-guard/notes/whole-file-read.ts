// A file(...) call may hold one level of nested parentheses, such as file(path.join(folder, name)).
const FILE_TEXT_READ = /\bfile\((?:[^()]|\([^()]*\))*\)\.(?:text|lines)\(\)/;
// cat counts only in shell context: after a backtick or $( on the same line, so a comment or string that says cat is left out.
const SHELL_START = /`|\$\(/;
// A cat whose arguments end at a backtick or the line end, not at a pipe or a redirect, reaches the result whole.
const CAT_ARGUMENTS = /\bcat[ \t]+(?![<>])[^|>`]*/g;

export const WHOLE_READ_NOTE = 'context-guard: this script reads a whole file. When the file may be long, read a part with file(path).slice(offset, limit), or find the lines with rg first.';

function lineReadsWithShellCat(line: string): boolean {
  const shellStart = line.search(SHELL_START);
  if (shellStart === -1) return false;

  return [...line.slice(shellStart).matchAll(CAT_ARGUMENTS)].some(({ 0: catText, index }) => {
    const nextChar = line[shellStart + index + catText.length];
    return nextChar !== '|' && nextChar !== '>';
  });
}

export function readsWholeFile(scriptCode: string): boolean {
  return FILE_TEXT_READ.test(scriptCode) || scriptCode.split('\n').some(lineReadsWithShellCat);
}
