import { createApple } from './apple'
import { createGoogle } from './google'
import { createRi } from './ri'
import type { EngineOptions, MapEngine, Provider } from './types'
import { createYandex } from './yandex'

export function createEngine(provider: Provider, box: HTMLElement, options: EngineOptions, onFault: (message: string) => void): Promise<MapEngine> {
  if (provider === 'apple') return createApple(box, options)
  if (provider === 'google') return createGoogle(box, options, onFault)
  if (provider === 'yandex') return createYandex(box, options)
  return createRi(box, options)
}
