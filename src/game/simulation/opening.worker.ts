import { simulateOpening } from './opening'
import type { Pool } from '../strategy/wagerCoach'

self.onmessage = ({data}: MessageEvent<Pool>) => {
  try {
    self.postMessage(simulateOpening(data))
  } catch (error) {
    self.postMessage(error instanceof RangeError ? 'short' : 'error')
  }
}
