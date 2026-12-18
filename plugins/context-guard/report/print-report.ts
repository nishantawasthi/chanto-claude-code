import { REPORT_DAYS } from '../store/caps-log.ts';
import { readCapEntries } from '../store/caps-entries.ts';
import { formatCapsReport, summarizeCaps } from './caps-summary.ts';

const [dataFolder] = process.argv.slice(2);
if (!dataFolder) throw new Error('Pass the plugin data folder as the first argument.');

console.log(formatCapsReport(summarizeCaps(readCapEntries(dataFolder), Date.now(), REPORT_DAYS), REPORT_DAYS));
