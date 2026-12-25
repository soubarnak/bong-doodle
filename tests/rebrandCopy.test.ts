import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { auth as authEn } from '../src/lib/i18n/en/auth'
import { home as homeEn } from '../src/lib/i18n/en/home'
import { shell as shellEn } from '../src/lib/i18n/en/shell'
import { auth as authPtBr } from '../src/lib/i18n/pt-BR/auth'
import { home as homePtBr } from '../src/lib/i18n/pt-BR/home'
import { shell as shellPtBr } from '../src/lib/i18n/pt-BR/shell'
import { auth as authRu } from '../src/lib/i18n/ru/auth'
import { home as homeRu } from '../src/lib/i18n/ru/home'
import { shell as shellRu } from '../src/lib/i18n/ru/shell'
import { auth as authZhCn } from '../src/lib/i18n/zh-CN/auth'
import { home as homeZhCn } from '../src/lib/i18n/zh-CN/home'
import { shell as shellZhCn } from '../src/lib/i18n/zh-CN/shell'

const repoRoot = resolve(import.meta.dirname, '..')
const readRepoFile = (relPath: string) => readFileSync(resolve(repoRoot, relPath), 'utf8')

const locales = [
  { name: 'en', shell: shellEn, auth: authEn, home: homeEn },
  { name: 'pt-BR', shell: shellPtBr, auth: authPtBr, home: homePtBr },
  { name: 'ru', shell: shellRu, auth: authRu, home: homeRu },
  { name: 'zh-CN', shell: shellZhCn, auth: authZhCn, home: homeZhCn },
] as const

describe('T5 rebrand copy, email identity, and MCP identity', () => {
  it('labels the shared login and dashboard wordmark Doodle', () => {
    expect(readRepoFile('src/components/ui/wordmark.tsx')).toContain("children = 'Doodle'")
  })

  it('uses Doodle across the workspace, settings and canvas', () => {
    for (const { name } of locales) {
      for (const page of ['workspace', 'settings', 'canvas', 'ui']) {
        expect(readRepoFile(`src/lib/i18n/${name}/${page}.ts`)).not.toContain('bong-doodle')
      }
    }
  })

  it('test_ac13_locales_use_bong_doodle_in_shell_auth_home', () => {
    for (const locale of locales) {
      // Keys must stay intact (not renamed) and display Doodle as the product name.
      expect(locale.shell.website, `${locale.name} shell.website`).toContain('Doodle')
      expect(locale.shell.feedbackLede, `${locale.name} shell.feedbackLede`).toContain('Doodle')
      expect(locale.shell.updateBody, `${locale.name} shell.updateBody`).toContain('Doodle')
      expect(locale.shell.starTitle, `${locale.name} shell.starTitle`).toContain('Doodle')
      expect(locale.shell.starBody, `${locale.name} shell.starBody`).toContain('Doodle')

      expect(locale.auth.networkError, `${locale.name} auth.networkError`).toContain('Doodle')
      expect(locale.auth.unreachable, `${locale.name} auth.unreachable`).toContain('Doodle')
      expect(locale.auth.openDoodle, `${locale.name} auth.openDoodle`).toContain('Doodle')
      expect(locale.auth.serverTitle, `${locale.name} auth.serverTitle`).toContain('Doodle')
      expect(locale.auth.serverLede, `${locale.name} auth.serverLede`).toContain('Doodle')
      expect(locale.auth.desktopConnectTitle, `${locale.name} auth.desktopConnectTitle`).toContain('Doodle')
      expect(locale.auth.editorConnectTitle, `${locale.name} auth.editorConnectTitle`).toContain('Doodle')

      expect(locale.home.composerAria, `${locale.name} home.composerAria`).toContain('Doodle')
      expect(locale.home.meterGeminiCloud, `${locale.name} home.meterGeminiCloud`).toContain('Doodle')
      expect(locale.home.meterNoFreeTier, `${locale.name} home.meterNoFreeTier`).toContain('Doodle')
      expect(locale.home.upgradeDefaultReason, `${locale.name} home.upgradeDefaultReason`).toContain('Doodle')
    }
  })

  it('test_ac14_email_from_auth_and_email_change_identify_bong_doodle', () => {
    const envSource = readRepoFile('server/env.ts')
    expect(envSource).toMatch(/EMAIL_FROM:\s*str\(\{\s*default:\s*'Doodle <no-reply@localhost>'\s*\}\)/)

    const authSource = readRepoFile('server/auth.ts')
    expect(authSource).toMatch(/subject:\s*'Reset your Doodle password'/)
    expect(authSource).toMatch(/subject:\s*'Verify your Doodle email'/)
    expect(authSource).not.toMatch(/subject:\s*'Reset your doop password'/)
    expect(authSource).not.toMatch(/subject:\s*'Verify your doop email'/)

    const emailChangeSource = readRepoFile('server/emailChange.ts')
    expect(emailChangeSource).toMatch(/subject:\s*'Confirm your new Doodle sign-in email'/)
    expect(emailChangeSource).toMatch(/subject:\s*'Verify your new Doodle sign-in email'/)
    expect(emailChangeSource).toMatch(/subject:\s*'Your Doodle sign-in email changed'/)
    expect(emailChangeSource).not.toMatch(/subject:\s*'[^']*doop[^']*'/i)
  })

  it('test_ac14_mcp_server_identifies_bong_doodle', () => {
    const mcpSource = readRepoFile('server/mcp.ts')
    expect(mcpSource).toMatch(/new McpServer\(\s*\{\s*name:\s*'[^']*bong-doodle[^']*'/i)
    expect(mcpSource).toMatch(/product:\s*'bong-doodle'/)
  })

  it('test_ac15_keeps_doop_env_vars_markers_and_license', () => {
    const envSource = readRepoFile('server/env.ts')
    for (const envVar of [
      'DOOP_AGENT_PROVIDER',
      'DOOP_AGENT_MODEL',
      'DOOP_LEAN_FRAME_STORAGE',
      'DOOP_COMPACT_FRAME_STORAGE',
      'DOOP_WRITE_BOUNDARY',
      'DOOP_TEST_HOOKS',
    ]) {
      expect(envSource).toContain(`${envVar}:`)
    }

    expect(readRepoFile('shared/comments.ts')).toContain('data-doop')
    expect(readRepoFile('shared/componentEngine.ts')).toContain('doop-use')

    const license = readRepoFile('LICENSE')
    expect(license).toContain('GNU AFFERO GENERAL PUBLIC LICENSE')
    expect(license).toContain('Version 3')
  })
})

it('names Doodle in onboarding and repo import prompts', () => {
  for (const file of ['Onboarding', 'RepoAgentGuide']) {
    expect(readFileSync(resolve('src/components', file + '.tsx'), 'utf8')).toContain('Doodle canvas')
  }
})
