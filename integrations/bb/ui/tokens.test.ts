import { expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
// @ts-expect-error -- plain ESM script without declarations
import { renderTokens } from '../scripts/sync-tokens.mjs'

const theme = fileURLToPath(new URL('../../../src/theme.css', import.meta.url))

it.skipIf(!existsSync(theme))('keeps the generated palette in sync with Local Repos (run npm run sync-tokens)', () => {
  const generated = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8')
  expect(generated).toBe(renderTokens(readFileSync(theme, 'utf8')))
  expect(generated).toContain('--lr-danger:')
})
