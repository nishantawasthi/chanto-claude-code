import { writeFileSync } from 'node:fs'

import { hashPageSources, PAGE_SOURCES_PATH } from './page-sources.mjs'

writeFileSync(PAGE_SOURCES_PATH, `${JSON.stringify(hashPageSources(), null, 2)}\n`)
