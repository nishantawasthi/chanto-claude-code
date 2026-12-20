import path from 'path';
import { spawnSync } from 'child_process';

const guard = path.join(import.meta.dirname, 'guard.ts');

function denialFor(filePath: string, content: string, env: Record<string, string> = {}): string | null {
  const guardRun = spawnSync('node', [guard], {
    input: JSON.stringify({ tool_name: 'Write', tool_input: { file_path: filePath, content } }),
    encoding: 'utf8',
    env: { ...process.env, CLEAN_CODE_GUARD: '', ...env },
  });
  return guardRun.stdout ? JSON.parse(guardRun.stdout).hookSpecificOutput.permissionDecisionReason : null;
}

export { denialFor };
