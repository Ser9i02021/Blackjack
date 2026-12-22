import { defaults, policies, SessionShoe, stream, validate, wager, type SessionConfig } from './session'
import { sessionChart } from './sessionChart'

export const filters = [
  {name:'Flat · +2', entry:2, exit:2, policy:0},
  {name:'Flat · +3', entry:3, exit:3, policy:0},
  {name:'Flat · +3 to shuffle', entry:3, exit:-Infinity, policy:0},
  {name:'Flat · +2 to negative', entry:2, exit:0, policy:0},
  {name:'1–8 · +2', entry:2, exit:2, policy:3},
] as const
export const names = [...policies, ...filters.map(f=>f.name)]
export const checkpoints = [100,250,500,1000,2000,5000]
export type BackConfig = SessionConfig & { guestStays:boolean }
export const reference:BackConfig={...defaults,paths:30000,rounds:5000,guestStays:false}

const total=(low:number,ace:boolean)=>low+(ace&&low<=11?10:0)
// In the extra-seat sensitivity study, the tracked player acts first.
// Each player can split to four hands. Both settle against the same dealer.
class Seat {
  a=new Uint8Array(4)
  b=new Uint8Array(4)
  totals=new Uint8Array(4)
  stakes=new Uint8Array(4)
  size=1
  live=false
  natural=false
  units=1
  play(cards:Uint8Array,k:number,up:number,a:number,b:number,spare:number){
    this.a[0]=a;this.b[0]=b
    this.live=false;this.size=1;this.units=1
    this.natural=total(a+b,a===1||b===1)===21
    if(this.natural)return k
    for(let j=0;j<this.size;j++){
      const x=this.a[j],y=this.b[j]
      let p=x+y,ace=x===1||y===1
      const phase=this.size===1?0:this.size===4?2:1
      const act=sessionChart[(((phase*5+Math.min(4,spare))*10+up-1)*10+x-1)*10+y-1]
      if(act==='P'){
        this.b[j]=cards[k++];this.a[this.size]=y;this.b[this.size++]=cards[k++]
        spare--;this.units++;j--
        continue
      }
      this.stakes[j]=1
      if(act==='D'){
        const z=cards[k++];p+=z;ace||=z===1
        this.stakes[j]=2;spare--;this.units++
      }else if(act==='H'){
        for(;;){
          const z=cards[k++];p+=z;ace||=z===1
          const t=total(p,ace)
          if(ace&&p<=11?t>18||(t===18&&up>=2&&up<=8):t>=(up===1||up>=7?17:up<=3?13:12))break
        }
      }
      this.totals[j]=total(p,ace)
      this.live||=this.totals[j]<=21
    }
    return k
  }
}

class SharedShoe extends SessionShoe {
  tracked=new Seat()
  guest=new Seat()
  shared=Array.from({length:234},()=>({end:0,net10:0,stake10:0}))
  limited={end:0,net10:0,stake10:0}
  override reset(random:()=>number){
    super.reset(random)
    for(const x of this.shared)x.end=0
  }
  join(k:number,c:BackConfig,balance:number,bet:number){
    const out=balance>=8*bet?this.shared[k]:this.limited
    if(out!==this.limited&&out.end)return out
    const {cards,tracked,guest}=this
    const a=cards[k++],g=cards[k++],up=cards[k++],b=cards[k++],h=cards[k++],hole=cards[k++]
    let d=up+hole,ace=up===1||hole===1
    if(total(d,ace)===21){
      out.net10=total(a+b,a===1||b===1)===21?0:-10
      out.end=k;out.stake10=10
      return out
    }
    k=tracked.play(cards,k,up,a,b,Math.floor(balance/bet)-1)
    k=guest.play(cards,k,up,g,h,7)
    while((tracked.live||guest.live)&&total(d,ace)<17){
      const z=cards[k++];d+=z;ace||=z===1
    }
    d=total(d,ace)
    out.net10=tracked.natural?(c.payout==='3:2'?15:12):0
    if(!tracked.natural)for(let j=0;j<tracked.size;j++){
      const t=tracked.totals[j]
      out.net10+=10*tracked.stakes[j]*(t>21?-1:d>21||t>d?1:t===d?0:-1)
    }
    out.stake10=10*tracked.units;out.end=k
    return out
  }
}

function bounds(k:number,n:number){
  const p=k/n,z=1.95996398454,t=1+z*z/n
  const m=(p+z*z/(2*n))/t,w=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/t
  return [Math.max(0,m-w),Math.min(1,m+w)]
}
export function backStudy(c:BackConfig){
  validate(c)
  if(c.insurance!=='decline'||c.rounds!==5000)throw Error('Study requires 5000 rounds with insurance declined')
  const n=c.paths
  const cells=names.map(()=>checkpoints.map(()=>({
    net:new Float64Array(n),dd:new Float64Array(n),ruined:0,ahead:0,played:0,waited:0,staked:0,entries:0
  })))
  const shoes:SharedShoe[]=[]
  for(let path=0;path<n;path++){
    const rng=stream(c.seed,path)
    let available=0
    for(let id=0;id<names.length;id++){
      const filter=filters[id-policies.length]
      let balance=c.start,peak=balance,dd=0,pos=234,shoeIndex=0,shoe=shoes[0],active=false
      let played=0,waited=0,staked=0,entries=0
      for(let at=0;at<checkpoints.length;at++){
        while(played+waited<checkpoints[at]&&balance>=c.min){
          if(pos>=234){
            shoe=shoes[shoeIndex]??(shoes[shoeIndex]=new SharedShoe())
            if(shoeIndex>=available){shoe.reset(rng);available++}
            pos=0;shoeIndex++;active=false
          }
          const tc=Math.trunc(52*shoe.rc[pos]/(312-pos))
          if(filter){
            if(active&&tc<filter.exit)active=false
            if(!active&&tc>=filter.entry){active=true;entries++}
            if(!active){
              // Only the guest plays. The entire settled deal becomes public.
              pos=shoe.play(pos,c,10*c.min,c.min).end
              waited++
              continue
            }
          }
          const bet=wager(c,filter?.policy??id,balance,tc)
          const deal=c.guestStays?shoe.join(pos,c,balance,bet):shoe.play(pos,c,balance,bet)
          pos=deal.end;played++
          balance+=deal.net10*bet/10
          staked+=deal.stake10*bet/10
          if(!Number.isSafeInteger(balance)||balance<0||pos>312)throw Error('Invalid settlement')
          peak=Math.max(peak,balance);dd=Math.max(dd,1-balance/peak)
        }
        const s=cells[id][at]
        s.net[path]=(balance-c.start)/100;s.dd[path]=dd
        s.ahead+=Number(balance>c.start);s.ruined+=Number(balance<c.min)
        s.played+=played;s.waited+=waited;s.entries+=entries;s.staked+=staked
      }
    }
  }
  return cells.flatMap((series,id)=>series.map((s,at)=>{
    function summary(base?:Float64Array){
      let sum=0,ss=0
      for(let i=0;i<n;i++){
        const v=s.net[i]-(base?base[i]:0)
        sum+=v;ss+=v*v
      }
      const m=sum/n,w=1.96*Math.sqrt(Math.max(0,ss-sum*m)/(n*(n-1)))
      return [m,m-w,m+w]
    }
    const [mean,lo,hi]=summary()
    const [vsFlat,flatLo,flatHi]=summary(cells[0][at].net)
    const [vsRamp,rampLo,rampHi]=summary(cells[3][at].net)
    const sorted=s.net.slice().sort()
    const [ruinLo,ruinHi]=bounds(s.ruined,n),[aheadLo,aheadHi]=bounds(s.ahead,n)
    return {id,name:names[id],rounds:checkpoints[at],mean,lo,hi,median:(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2,
      p05:sorted[Math.ceil(.05*n)-1],p95:sorted[Math.ceil(.95*n)-1],ruined:s.ruined,ruin:s.ruined/n,ruinLo,ruinHi,
      ahead:s.ahead/n,aheadLo,aheadHi,played:s.played/n,watched:s.waited/n,entries:s.entries/n,
      staked:s.staked/(100*n),returnPerStaked:s.staked?mean*n*100/s.staked:0,
      avgDrop:s.dd.reduce((a,b)=>a+b,0)/n,drop95:s.dd.sort()[Math.ceil(.95*n)-1],vsFlat,flatLo,flatHi,vsRamp,rampLo,rampHi}
  }))
}
