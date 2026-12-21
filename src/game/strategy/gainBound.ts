// For hands starting with a split ten, t is 12..21. Value relative to
// standing all hands. The unknown prior ranks are integrated by history.
// At a fixed (H,M,L) removal vector the mass of each specific next physical
// card depends only on its category. Let an adversary reassign the remaining
// rank counts within each category on every draw. This contains every real
// allocation, so the resulting value bounds the best actual continuation.
export function gainBound(caps:number[],up:number,h17:boolean,history:(k:number)=>bigint,horizon:number){
  const groups=[[1,10],[7,8,9],[2,3,4,5,6]]
  const steps=[1,128,16384]
  const totals=groups.map(g=>g.reduce((s,x)=>s+caps[x],0))
  const smallest=groups.map(g=>Math.min(...g.map(x=>caps[x])))
  const removed=(k:number,i:number)=> i===0?k%128:i===1?(k>>7)%128:k>>14
  const depth=(k:number)=>removed(k,0)+removed(k,1)+removed(k,2)
  // Allocate as many remaining physical cards as possible to the ranks
  // with the largest child values.
  function top(k:number,f:(r:number,next:number)=>bigint){
    let sum=0n
    for(let g=0;g<3;g++){
      const next=k+steps[g]
      let n=totals[g]-removed(k,g)
      if(n<=0||!history(next))continue
      const gone=removed(k,g)
      if(gone<=smallest[g]){
        let least:bigint|undefined
        for(const r of groups[g]){
          const v=f(r,next)
          sum+=BigInt(caps[r])*v
          if(least===undefined||v<least)least=v
        }
        if(gone)sum-=BigInt(gone)*least!
        continue
      }
      const xs=groups[g].map(r=>({value:f(r,next),cap:caps[r]}))
      xs.sort((a,b)=>a.value<b.value?1:a.value>b.value?-1:0)
      for(const x of xs){
        const used=Math.min(n,x.cap)
        sum+=BigInt(used)*x.value
        n-=used
        if(!n)break
      }
    }
    return sum
  }
  const cache=new Map<number,bigint[]>()
  // For each total, bound the one-card change versus standing. Put the
  // hypothetical single player card after the dealer by exchangeability.
  const net=(p:number,d:number)=>p>21?-1:d>21?1:Math.sign(p-d)
  const dealerMemo=new Map<number,bigint[]>()
  function dealer(k:number,low:number,ace:boolean):bigint[]{
    const soft=ace&&low<=11
    const d=low+(soft?10:0)
    const stop=d>17||(d===17&&!(h17&&soft))
    const code=k*128+(stop?Math.min(22,d)+64:low+(soft?32:0))
    const old=dealerMemo.get(code)
    if(old)return old
    const res:bigint[]=[]
    if(depth(k)>=horizon)return Array(19).fill(3n*history(k))
    if(stop){
      res[18]=2n*top(k,(x,next)=>BigInt(net(x===1?21:10+x,d))*history(next))-BigInt(net(20,d))*history(k)
      for(let t=12;t<=20;t++){
        const hit=top(k,(x,next)=>BigInt(net(t+x,d))*history(next))
        const standing=BigInt(net(t,d))*history(k)
        res[t-12]=hit-standing
        res[t-3]=2n*hit-standing
      }
    }else{
      const children:Array<bigint[]>=[]
      for(let g=0;g<3;g++){
        const next=k+steps[g]
        if(totals[g]<=removed(k,g)||!history(next))continue
        for(const r of groups[g])children[r]=dealer(next,low+r,soft||r===1)
      }
      for(let i=0;i<19;i++)res[i]=top(k,r=>children[r][i])
    }
    dealerMemo.set(code,res)
    return res
  }
  // Mask bit j denotes a pair of tens on waiting hand j. Other
  // waiting totals may be chosen adversarially when their turn starts.
  const none=Array<bigint>(12).fill(0n)
  function bound(k:number,len:number,mask=0,slots=0):bigint[]{
    if(!len)return none
    if(!slots)mask=0
    const id=k*512+len+8*mask+128*slots
    const old=cache.get(id)
    if(old)return old
    const m=history(k)
    if(!m)return none
    if(depth(k)>=16 || depth(k)+2>=horizon)return Array(12).fill(BigInt(3*len+2*slots)*m)
    const values:bigint[]=[]
    const u=dealer(k,up,false)
    const later=(v:number)=>bound(v,len-1,mask>>1,mask?slots:0)[mask&1?10:9]
    const stand=later(k)
    let best=stand
    const next=steps.map((s,i)=>totals[i]>removed(k,i)?bound(k+s,len,mask,mask?slots:0):none)
    const rest=steps.map((s,i)=>totals[i]>removed(k,i)?later(k+s):0n)
    const dbl=top(k,(_,v)=>rest[steps.indexOf(v-k)])
    for(let i=0;i<9;i++){
      const hit=top(k,(r,v)=>{
        const g=steps.indexOf(v-k)
        return i+r>=9?rest[g]:next[g][i+r]
      })
      const a=u[i]+hit,b=u[i+9]+dbl
      values[i]=a>b?a:b
      if(values[i]>best)best=values[i]
      if(values[i]<stand)values[i]=stand
    }
    values[9]=best
    values[10]=values[8]
    if(slots){
      const extra=top(k,(x,v)=>top(v,(y,w)=>{
        const tail=mask+(y===10?1<<(len-1):0)
        if(x===1)return bound(w,len,tail>>1,slots-1)[tail&1?10:9]
        return bound(w,len+1,tail,slots-1)[x===10?10:x-2]
      }))
      if(extra+u[18]>values[10])values[10]=extra+u[18]
    }
    cache.set(id,values)
    return values
  }
  return {bound,dealer}
}
