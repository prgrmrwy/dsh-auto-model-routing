import type { FamilyStrategy } from './types.js'

export const gemini = {
  id: 'gemini',
  label: 'Gemini',
  modelPrefixes: ['gemini-'],
  effortStarts: {
    'gemini-4-carbon': 'medium',
    'gemini-4-neon': 'high',
    'gemini-4-hydrogen': 'high',
    'gemini-helium': 'high',
    'gemini-3.8-flash': 'medium',
  },
  childModels: { bounded: 'gemini-helium', analytical: 'gemini-4-neon', frontier: 'gemini-4-carbon' },
} as const satisfies FamilyStrategy
