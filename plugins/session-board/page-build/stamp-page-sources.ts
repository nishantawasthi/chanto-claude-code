import { writeFileSync } from 'node:fs'

import { hashPageSources, PAGE_SOURCES_PATH } from './page-sources.ts'

writeFileSync(PAGE_SOURCES_PATH, `${JSON.stringify(hashPageSources(), null, 2)}\n`)
