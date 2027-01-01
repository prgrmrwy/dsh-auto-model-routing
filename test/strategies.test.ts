import { describe, expect, it } from 'vitest'
import { createRegistry, registry, BUILTIN_STRATEGIES, type FamilyStrategy } from '../src/strategies/index.js'
import { policyEffort } from '../src/routing.js'
import oracle from './fixtures/routing-oracle-0.4.2.json' with { type: 'json' }

const deepseek: FamilyStrategy = {
  id: 'deepseek', label: 'DeepSeek', modelPrefixes: ['deepseek-'],
  effortStarts: { 'deepseek-v5': 'medium' }, childModels: { bounded: 'deepseek-v5', analytical: 'deepseek-v5', frontier: 'deepseek-v5' },
}
const [claude, codex, gemini] = BUILTIN_STRATEGIES

it('spec Scenario "内置注册表可构造且不含 provider 知识"', () => {
  expect(() => createRegistry(BUILTIN_STRATEGIES)).not.toThrow()
  const extended = createRegistry([...BUILTIN_STRATEGIES, deepseek])
  expect(extended.ids()).toEqual(['claude', 'codex', 'gemini', 'deepseek'])
  for (const s of extended.strategies) expect(Object.hasOwn(s, 'transports')).toBe(false)
  expect('providers' in extended).toBe(false)
  expect('hasProvider' in extended).toBe(false)
})

describe('spec Scenario "冲突的注册表拒绝构造"', () => {
  const cases: [string, FamilyStrategy[], RegExp][] = [
    ['duplicate id', [claude!, codex!, gemini!, { ...deepseek, id: 'codex' }], /codex/],
    ['overlapping model prefix', [claude!, codex!, gemini!, { ...deepseek, modelPrefixes: ['GPT-6-'] }], /GPT-6-.*gpt-|gpt-.*GPT-6-/],
    ['overlapping gemini prefix', [claude!, codex!, gemini!, { ...deepseek, modelPrefixes: ['GEMINI-4-'] }], /GEMINI-4-.*gemini-|gemini-.*GEMINI-4-/],
    ['invalid effort start', [claude!, codex!, gemini!, { ...deepseek, effortStarts: { 'deepseek-v5': 'max' as never } }], /max/],
    ['duplicate effort key', [claude!, codex!, gemini!, { ...deepseek, effortStarts: { 'gpt-6-luna': 'high' } }], /gpt-6-luna/],
    ['duplicate gemini effort key', [claude!, codex!, gemini!, { ...deepseek, effortStarts: { 'gemini-4-neon': 'high' } }], /gemini-4-neon/],
    ['missing capability slot', [claude!, codex!, gemini!, { ...deepseek, childModels: { bounded: 'deepseek-v5', analytical: 'deepseek-v5' } as never }], /frontier/],
    ['slot with slash', [claude!, codex!, gemini!, { ...deepseek, childModels: { bounded: 'codex/gpt-6-luna', analytical: 'deepseek-v5', frontier: 'deepseek-v5' } }], /codex\/gpt-6-luna/],
    ['unknown key transports', [claude!, codex!, gemini!, { ...deepseek, transports: { 'opencode-go': '' } } as never], /transports/],
  ]
  it.each(cases)('%s', (_name, strategies, message) => {
    let built: unknown
    expect(() => { built = createRegistry(strategies) }).toThrow(message)
    expect(built).toBeUndefined()
  })
})

const ALL = ['low', 'medium', 'high', 'xhigh', 'max']
/** Intentional deviation from the frozen 0.4.2 oracle: Sol starts at high, one step above it. */
const solRaised = (model: string, effort: string) =>
  /(^|\/)gpt-6\.1-sol$/.test(model) ? ({ low: 'medium', medium: 'high', high: 'xhigh' } as Record<string, string>)[effort] ?? effort : effort
it('spec Scenario "effort 起点按模型名查找且保持原结果"', () => {
  expect(oracle.effortStarts.length).toBe(72)
  for (const row of oracle.effortStarts) {
    const run = () => policyEffort(row.model, row.depth as never, ALL, 'xhigh', row.defaultEffort ?? undefined)
    if ('error' in row) expect(run, JSON.stringify(row)).toThrow('unsupported')
    else expect(run(), JSON.stringify(row)).toBe(solRaised(row.model, row.value!))
  }
  expect(registry.effortStart('codex/gpt-6.1-sol')).toBe('high')
  // Other starting efforts and case-sensitive lookup remain unchanged.
  expect(registry.effortStart('opencode-go/gpt-6-luna')).toBe('high')
  expect(registry.effortStart('CLAUDE-OPUS-5-5')).toBeUndefined()
})

it('spec Scenario "effort 边界保持原结果"', () => {
  expect(oracle.effortBoundaries.length).toBe(6)
  for (const row of oracle.effortBoundaries) {
    const run = () => policyEffort(row.model, row.depth as never, row.supported, row.cap as never, row.defaultEffort ?? undefined)
    if ('error' in row) expect(run, JSON.stringify(row)).toThrow('起点不可验证')
    else expect(run(), JSON.stringify(row)).toBe(row.value)
  }
})

it('gemini effort starts, stepping, clamping and catalog-default fallback', () => {
  expect(registry.effortStart('gemini-4-carbon')).toBe('medium')
  expect(registry.effortStart('gemini-4-neon')).toBe('high')
  expect(registry.effortStart('gemini-4-hydrogen')).toBe('high')
  expect(registry.effortStart('gemini-helium')).toBe('high')
  expect(registry.effortStart('gemini-3.8-flash')).toBe('medium')
  expect(registry.effortStart('google/gemini-4-neon')).toBe('high')
  expect(registry.effortStart('google-vertex/gemini-4-carbon')).toBe('medium')
  expect(registry.effortStart('GEMINI-4-NEON')).toBeUndefined()
  expect(registry.effortStart('gemini-2.5-pro')).toBeUndefined()

  const three = ['low', 'medium', 'high']
  const four = ['low', 'medium', 'high', 'xhigh']
  const five = ['minimal', 'low', 'medium', 'high', 'xhigh']
  expect(['lower', 'baseline', 'higher'].map(d => policyEffort('gemini-4-carbon', d as never, three, 'xhigh'))).toEqual(['low', 'medium', 'high'])
  expect(['lower', 'baseline', 'higher'].map(d => policyEffort('gemini-3.8-flash', d as never, three, 'xhigh'))).toEqual(['low', 'medium', 'high'])
  expect(['lower', 'baseline', 'higher'].map(d => policyEffort('gemini-4-neon', d as never, four, 'xhigh'))).toEqual(['medium', 'high', 'xhigh'])
  expect(['lower', 'baseline', 'higher'].map(d => policyEffort('gemini-4-hydrogen', d as never, four, 'xhigh'))).toEqual(['medium', 'high', 'xhigh'])
  expect(['lower', 'baseline', 'higher'].map(d => policyEffort('gemini-helium', d as never, five, 'xhigh'))).toEqual(['medium', 'high', 'xhigh'])
  // Adapters exposing only low/medium/high clamp higher at high; effort cap still applies.
  expect(policyEffort('google/gemini-4-neon', 'higher', three, 'xhigh')).toBe('high')
  expect(policyEffort('gemini-helium', 'higher', five, 'high')).toBe('high')
  expect(policyEffort('gemini-4-neon', 'baseline', four, 'medium')).toBe('medium')
  // Unlisted Gemini models fall back to catalog defaultEffort when supported, otherwise fail closed.
  expect(policyEffort('gemini-3.1-pro-preview', 'lower', three, 'xhigh', 'high')).toBe('medium')
  expect(() => policyEffort('gemini-2.5-pro', 'baseline', three, 'xhigh')).toThrow('unsupported')
})
