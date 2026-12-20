import { useEffect, useState } from 'react'
import type { solveDepth, DepthInput } from './game/strategy/countDeviations'
import Solver from './game/strategy/depth.worker?worker&inline'

type Result=ReturnType<typeof solveDepth>
export function useDepth(input:DepthInput|null) {
  const [done,setDone]=useState<{input:DepthInput; result:Result}>()
  useEffect(()=>{
    if(!input)return
    let active=true
    let worker:Worker|undefined
    function finish(result:Result){
      if(active && input)setDone({input,result})
      worker?.terminate()
      active=false
    }
    try{
      worker=new Solver()
      worker.onmessage=(event:MessageEvent<Result>)=>finish(event.data)
      worker.onerror=()=>finish(null)
      worker.onmessageerror=()=>finish(null)
      worker.postMessage(input)
    }catch{
      queueMicrotask(()=>finish(null))
    }
    return ()=>{active=false;worker?.terminate()}
  },[input])
  if(!input)return null
  // Never highlight a result computed for the previous decision.
  return done?.input===input?done.result:undefined
}
