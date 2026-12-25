import {evaluate} from './calibrate'
import type {Input} from '../strategy/hybrid'
self.onmessage=({data}:MessageEvent<Input>)=>{
  try{self.postMessage(evaluate(data))}
  catch{self.postMessage(null)}
}
