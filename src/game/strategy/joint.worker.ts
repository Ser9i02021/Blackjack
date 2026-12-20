import { analyzeJoint } from './jointStrategy'
import type { PublicGameState } from './types'

self.onmessage = (event: MessageEvent<PublicGameState>) => {
  self.postMessage(analyzeJoint(event.data))
}
