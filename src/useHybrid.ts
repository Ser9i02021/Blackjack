import {useEffect,useMemo,useRef,useState} from 'react'
import HybridWorker from './game/simulation/hybrid.worker?worker&inline'
import {publicPool} from './game/strategy/wagerCoach'
import type {CountingResult} from './game/strategy/exposedCardLedger'
import type {ShoeRules} from './game/shoe'
import {suggestion,type Block,type Calibration,type Output} from './game/strategy/hybrid'

export function useHybrid(plan:Block|null,active:boolean,visible:boolean,shoe:ShoeRules,bank:number,min:number,max:number,left:number,seen:CountingResult){
  const input=useMemo(()=>{
    if(!plan||!active||bank<min||plan.done>=plan.rounds)return null
    const pool=visible?publicPool(shoe,left,seen):null
    return {pool,plan,limits:{shoe,bank,min,max}}
  },[plan,active,visible,shoe,bank,min,max,left,seen])
  const cache=useRef<{key:string,value:Calibration}|null>(null)
  const [last,save]=useState<{input:typeof input,reply:Output|null}|null>(null)
  useEffect(()=>{
    if(!input?.pool)return
    const {plan:p,limits}=input
    // Rerank at session start, on edits and as the remaining horizon halves.
    const phase=Math.floor(Math.log2(p.rounds/(p.rounds-p.done)))
    const key=JSON.stringify([p.serial,phase,limits.min,limits.max,limits.shoe])
    const previous=cache.current?.key===key?cache.current.value:undefined
    let worker:Worker|undefined,live=true
    const finish=(reply:Output|null)=>{
      if(!live)return
      live=false
      clearTimeout(timer)
      worker?.terminate()
      if(reply?.calibration)cache.current={key,value:reply.calibration}
      save({input,reply})
    }
    const timer=setTimeout(()=>finish(null),45000)
    try{
      worker=new HybridWorker()
      worker.onmessage=({data}:MessageEvent<Output|null>)=>finish(data)
      worker.onerror=()=>finish(null)
      worker.postMessage({...input,previous})
    }catch{finish(null)}
    return ()=>{live=false;clearTimeout(timer);worker?.terminate()}
  },[input])
  if(!input)return null
  const loading=!!input.pool && last?.input!==input
  const result=input.pool&&last?.input===input?last.reply:null
  return {...suggestion(input.plan,input.limits,result),loading,result,visible,shuffle:input.pool?.shuffle}
}
