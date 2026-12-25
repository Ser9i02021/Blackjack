import { reservedStake } from '../strategy/hybrid'
import { shuffleAt } from '../shoe'
import type { Pool } from '../strategy/wagerCoach'
import { buildRound } from './opening'
import { stream } from './session'

export type ForecastInput = {
  pool: Pool, bank: number, min: number, max: number, next: number, horizon: number, reserve?: boolean
}
export function advance(bet:number, net:number, bankAfter:number, min:number, max:number) {
  const wanted=net<0 ? bet*2 : net>0 ? min : bet
  return wanted>bankAfter || wanted>max ? min : wanted
}
export function interval(events:number,n:number) {
  const p=events/n,z=1.95996398454,k=z*z/n
  const mid=(p+k/2)/(1+k), half=z*Math.sqrt((p*(1-p)+k/4)/n)/(1+k)
  return [Math.max(0,mid-half), Math.min(1,mid+half)]
}

export function pathBudget(horizon:number){
  return Math.min(10000,Math.max(500,Math.floor(5000000/horizon)))
}

export function forecast(q:ForecastInput, paths=pathBudget(q.horizon), seed=901828) {
  const {pool,bank,min,max,next,horizon}=q
  if (![bank,min,max,next,horizon,paths].every(Number.isSafeInteger) || min<=0 || min%10 ||
      next%10 || min>next || next>Math.min(bank,max) || horizon<1 || paths<2) throw Error('Invalid limits')
  const play=buildRound(pool)
  const size=52*pool.shoe.deckCount, cut=shuffleAt(pool.shoe)
  const full=Uint8Array.from({length:size},(_,i)=>Math.min(10,1+Math.floor(i/(size/13))))
  const initial=Uint8Array.from(pool.counts.flatMap((n,i)=>Array(n).fill(i+1)))
  const bound=Float64Array.from({length:size+1},(_,n)=>n ? 4294967296-(4294967296%n) : 0)
  const cards=new Uint8Array(size)
  let left=0
  function draw(){
    if(left===0) throw new RangeError('Shoe exhausted')
    return cards[--left]
  }
  // The two policies replay the same sequence of shuffled shoes per session.
  function run(progression:boolean) {
    let held=0,sum=0,ss=0,ruins=0,table=0,funds=0,blocked=0,ahead=0,loss=0
    const nets=new Float64Array(paths)
    for(let i=0;i<paths;i++){
      const random=stream(seed,i)
      let cash=bank,bet=progression?next:min,hitCap=false,short=false,limited=false
      for(let t=0;t<horizon && cash>=min;t++){
        if(t===0 || size-left>=cut){
          const source=t===0?initial:full
          cards.set(source)
          left=source.length
          for(let k=left;k>1;k--){
            let r=random()
            while(r>=bound[k])r=random()
            const j=r%k,x=cards[j]
            cards[j]=cards[k-1];cards[k-1]=x
          }
        }
        if(progression && q.reserve){
          const amount=reservedStake(bet,cash,min,horizon-t)
          limited ||= amount<bet
          bet=amount
        }
        const net=play(draw,Math.floor(cash/bet)-1)*bet/10
        cash+=net
        if(!Number.isSafeInteger(cash)||cash<0) throw Error('Invalid balance')
        if(progression){
          if(net<0 && t+1<horizon){
            hitCap ||= 2*bet>max
            short ||= 2*bet>cash
          }
          bet=advance(bet,net,cash,min,max)
        }
      }
      const result=(cash-bank)/100
      nets[i]=result
      sum+=result;ss+=result*result
      ruins+=Number(cash<min)
      held+=Number(limited);table+=Number(hitCap);funds+=Number(short);blocked+=Number(short||hitCap)
      ahead+=Number(cash>bank);loss+=Number(cash<bank)
    }
    nets.sort()
    const mean=sum/paths
    const margin=1.96*Math.sqrt(Math.max(0,ss-sum*mean)/(paths*(paths-1)))
    return {held,mean,margin,ruins,ruinCI:interval(ruins,paths),table,funds,blocked,ahead,loss,
      p05:nets[Math.ceil(paths*.05)-1],median:(nets[Math.floor((paths-1)/2)]+nets[Math.floor(paths/2)])/2}
  }
  return {paths,horizon,flat:run(false),martingale:run(true)}
}
export type Forecast=ReturnType<typeof forecast>
