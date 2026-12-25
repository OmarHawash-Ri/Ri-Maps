/** One notification: you should be there. Set when the trip starts, taken back when it ends. */
import { LocalNotifications } from '@capacitor/local-notifications'
import { native } from './platform'

export const askToNotify = async () => {
  if (native) await LocalNotifications.requestPermissions().catch(() => {})
}

export async function arriveNotice(to: string, inMs: number) {
  if (!native) return
  await LocalNotifications.schedule({ notifications: [{ id: 1, title: 'Ri Maps', body: `You should be at ${to}`, schedule: { at: new Date(Date.now() + inMs) } }] }).catch(() => {})
}

export async function cancelNotice() {
  if (native) await LocalNotifications.cancel({ notifications: [{ id: 1 }] }).catch(() => {})
}
