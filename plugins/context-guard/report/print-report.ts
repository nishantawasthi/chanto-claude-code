import fs from 'node:fs';
import path from 'node:path';
import type { CapEntry } from '../store/caps-log.ts';
import { formatCapsReport, summarizeCaps } from './caps-summary.ts';

const CAPS_LOG_NAME = 'caps.jsonl';
const DAYS_SHOWN = 14;

function readCapEntries(dataFolder: string): CapEntry[] {
  const capsLogPath = path.join(dataFolder, CAPS_LOG_NAME);
  if (!fs.existsSync(capsLogPath)) return [];

  const logLines = fs.readFileSync(capsLogPath, 'utf8').split('\n').filter(line => line.trim() !== '');
  return logLines.map((line): CapEntry => JSON.parse(line));
}

const [dataFolder] = process.argv.slice(2);
if (!dataFolder) throw new Error('Pass the plugin data folder as the first argument.');

console.log(formatCapsReport(summarizeCaps(readCapEntries(dataFolder), Date.now(), DAYS_SHOWN), DAYS_SHOWN));
