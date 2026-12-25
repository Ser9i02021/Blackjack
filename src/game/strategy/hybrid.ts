import { funding, type Estimate, type Limits, type Pool, type Sample } from './wagerCoach'
export const profiles = {
  protect: ['Limit losses','Minimize the average shortfall below your starting balance.'],
  balanced: ['Balanced growth','Favor growth while penalizing deep drawdowns.'],
  profit: ['Higher return','Target higher mean net profit. Accept a greater risk of ruin.'],
} as const
export const labels = {
  auto:'Choose for my profile', min:'Table minimum', quarter:'Quarter Kelly',
  half:'Half Kelly', kelly:'Full Kelly', small:'1–4 ramp', large:'1–8 ramp',
  fixed:'1% of balance', mart:'Classic Martingale', reserve:'Martingale with reserve', watch:'Sit out'
} as const
export type Profile=keyof typeof profiles
export const positive=['min','quarter','half','kelly','small','large','fixed'] as const
export const negative=['watch','min','fixed','mart','reserve'] as const
export type Up=typeof positive[number]
export type Down=typeof negative[number]
export type Plan={profile:Profile,rounds:number,up:Up|'auto',down:Down|'auto'}
export type Block=Plan & {observed?:number,done:number,start:number,next:number,serial:number}
export type Criteria={bank:number,min:number,max:number,step:number,exposure:number}
export type Signal={edge:number,low:number,high:number,tc:number,kelly:number}
export type Pair={up:Up,down:Down}
export type Score=Pair & {mean:number,loss:number,drop:number,ruin:number,growth:number}
export type Calibration={choice:Score,results:Score[],paths:number,rounds:number}
export type Input={limits:Limits,pool:Pool,plan:Block,previous?:Calibration}
export type Output={signal:Signal,calibration:Calibration|null,check?:Sample}
export function settings(limits:Limits):Criteria {
  const {step,exposure,floor}=funding(limits)
  return {bank:limits.bank,min:floor,max:limits.max,step,exposure}
}
export function hiLo(counts:number[]){
  const n=counts.reduce((x,y)=>x+y,0)
  const rc=counts[0]+counts[9]-counts.slice(1,6).reduce((x,y)=>x+y,0)
  return n?Math.trunc(52*rc/n)||0:0
}
// Solve the first-order log-growth condition on the full empirical payout distribution.
export function fraction(sample:Sample){
  let lo=0,hi=1
  for(const [t] of sample)if(t<0)hi=Math.min(hi,-10/t)
  for(let i=0;i<42;i++){
    const f=(lo+hi)/2
    if(sample.reduce((v,[t,n])=>v+n*t/(10+f*t),0)>0)lo=f
    else hi=f
  }
  return lo
}
export function signal(sample:Estimate,pool:Pool):Signal{
  let n=0,sum=0,sq=0
  for(const [t,count] of sample.check){n+=count;sum+=count*t;sq+=count*t*t}
  const edge=sum/(10*n)
  const w=1.96*Math.sqrt(Math.max(0,sq/(100*n)-edge*edge)/(n-1))
  return {edge,low:edge-w,high:edge+w,tc:hiLo(pool.counts),kelly:fraction(sample.fit)}
}
export function progression(rule:Up|Down){return rule==='mart'||rule==='reserve'}
// Keep one opening minimum per later table round before allowing a raise.
// This budget is a sizing heuristic. Splits and doubles can still use the reserve.
export function reservedStake(next:number,bank:number,min:number,left:number){
  return next<=bank-(left-1)*min?next:min
}
export function stake(rule:Up|Down,bank:number,c:Criteria,tc:number,kelly:number,next:number,left=1) {
  const {min,max,step,exposure}=c
  if(rule==='watch'||bank<min||max<min)return 0
  let want=min
  if(progression(rule))want=next>=min&&next<=bank&&next<=max?next:min
  if(rule==='reserve')want=reservedStake(want,bank,min,left)
  if(rule==='fixed')want=bank*.01
  if(rule==='small')want=min*Math.min(4,Math.max(1,tc))
  if(rule==='large')want=min*(tc<2?1:tc===2?2:tc===3?4:8)
  if(rule==='quarter'||rule==='half'||rule==='kelly')
    want=bank*kelly/(rule==='quarter'?4:rule==='half'?2:1)
  const cap=progression(rule)||rule==='fixed'?bank:Math.max(min,bank/exposure)
  return Math.max(min,Math.floor(Math.min(want,cap,max,bank)/step)*step)
}
export function observe(plan:Block):Block{
  if(plan.done>=plan.rounds)return plan
  return {...plan,done:plan.done+1,observed:(plan.observed??0)+1}
}
export function settle(plan:Block,net:number,bet:number,tracked:boolean,bank:number,min:number,max:number):Block{
  if(plan.done>=plan.rounds)return plan
  const wanted=!tracked||net>0?min:net===0?bet:bet*2
  return {...plan,done:plan.done+1,next:wanted>max||wanted>bank?min:wanted}
}
export function score(s:Score,p:Profile){
  return p==='profit'?s.mean:p==='protect'?-s.loss:s.growth-.25*s.drop
}
export function fallback(plan:Plan):Pair{
  return {up:plan.up==='auto'?'min':plan.up,down:plan.down==='auto'?'watch':plan.down}
}
export function suggestion(plan:Block,limits:Limits,result:Output|null){
  const c=settings(limits)
  const pair=result?.calibration?.choice??fallback(plan)
  const s=result?.signal
  const rule=s?(s.edge>0?pair.up:pair.down):pair.down==='watch'?'watch':'min'
  const amount=stake(rule,c.bank,c,s?.tc??0,s?.kelly??0,plan.next,plan.rounds-plan.done)
  let guarded=false
  if((rule==='kelly'||rule==='half'||rule==='quarter')&&amount>c.min&&result?.check){
    let sum=0,ss=0,n=0
    for(const [t,w] of result.check){
      const log=Math.log1p(t*amount/(10*c.bank))
      sum+=w*log;ss+=w*log*log;n+=w
    }
    const mean=sum/n
    guarded=!(mean>1.96*Math.sqrt(Math.max(0,ss/n-mean*mean)/(n-1)))
  }
  return {pair,rule,amount:guarded?c.min:amount,guarded}
}
