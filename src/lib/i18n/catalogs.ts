import type { Catalog } from '.'
import type { Locale } from '../../../shared/locales'
import { en } from './en'

/* One language's texts are a good part of the app's size, so a browser loads the one it reads in and no other.
   English is always there: its keys are the message keys, and it stands in for a text a language lacks. */
const LOADERS: Record<Exclude<Locale, 'en'>, () => Promise<Catalog>> = {
  'pt-BR': () => import('./pt-BR').then((module) => module.ptBR),
  'zh-CN': () => import('./zh-CN').then((module) => module.zhCN),
  ru: () => import('./ru').then((module) => module.ru),
}

const loaded: Partial<Record<Locale, Catalog>> = { en }

/** The texts of a language already loaded. */
export function catalogOf(locale: Locale): Catalog | undefined {
  return loaded[locale]
}

/** Makes a language's texts available. Rejects when they cannot be fetched. */
export async function loadCatalog(locale: Locale): Promise<void> {
  if (locale === 'en' || loaded[locale]) return
  loaded[locale] = await LOADERS[locale]()
}
