import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

// Touch feedback is a bonus: devices without it, or with it turned off, just skip it.
const quietly = (work: Promise<void>) => void work.catch(() => {})
export const bump = () => quietly(Haptics.impact({ style: ImpactStyle.Medium }))
export const cheer = () => quietly(Haptics.notification({ type: NotificationType.Success }))
