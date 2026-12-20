import { solveDepth, type DepthInput } from './countDeviations'

self.onmessage = (event:MessageEvent<DepthInput>) => self.postMessage(solveDepth(event.data))
