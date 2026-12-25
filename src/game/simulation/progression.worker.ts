import {forecast, type ForecastInput} from './progression'
self.onmessage=({data}:MessageEvent<ForecastInput>)=>{
  try {self.postMessage(forecast(data))}
  catch(e){self.postMessage(e instanceof RangeError?'short':'error')}
}
