/** A traveller's own key for Google or Yandex maps. These keys are made to live in an app, not secret. */
export const BUILT_IN: Record<'google' | 'yandex', string> = {
  google: import.meta.env.VITE_GOOGLE_MAPS_KEY ?? '',
  yandex: import.meta.env.VITE_YANDEX_MAPS_KEY ?? '',
}
