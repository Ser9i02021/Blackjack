import {sessionStudy,type SessionConfig} from './session'
self.onmessage=(event:MessageEvent<{config:SessionConfig;checkpoints:number[]}>)=>{
  try{
    const {config,checkpoints}=event.data
    const results=sessionStudy(config,checkpoints,n=>self.postMessage({progress:n}))
    self.postMessage({results})
  }catch(e){self.postMessage({error:e instanceof Error?e.message:'Simulation failed.'})}
}
