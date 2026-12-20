// Evaluate the expected net, in opening wagers, of forcing each legal move
// and continuing with the project's Basic Strategy policy. Full funding.
import {out,standardRules,coach,allowed,verify,save,ranks,cards,full,decks,flags,doubles,caps} from './common.mjs'
import {openSync,writeSync,closeSync} from 'node:fs'
import assert from 'node:assert/strict'
const limited=process.argv.includes('--bankroll')
const quick=limited||process.argv.includes('--openings')
const tiny=1e-10
function writer(name,columns){
  const file=openSync(out+name+'.csv','w')
  writeSync(file,columns.join(',')+'\n')
  let block=''
  return row=>{
    if(row)block+=row.join(',')+'\n'
    if(block.length>65536||!row){writeSync(file,block);block=''}
    if(!row)closeSync(file)
  }
}
const header=['decks','rule','pair','up','DAS','doubleRule','maxHands','RSA','LS','hands','siblings','coach','best','loss','hit','stand','double','split','surrender']
const openings=writer(limited?'bankroll':'openings',limited?[...header,'startingUnits']:header)
const later=quick?()=>{}:writer('redrawn-pairs',header)
const metrics=()=>({checked:0,different:0,worst:0,aboveHalfPercent:0,wrongSplitChoice:0})
const stats={opening:metrics(),defaultOpening:metrics(),redraw:metrics(),capReached:metrics(),canResplit:metrics(),defaultRedraw:metrics()}
function keep(m,loss,recommended,best) {
  m.checked++
  if(loss>tiny){
    m.different++
    m.worst=Math.max(loss,m.worst)
    if(loss>0.005)m.aboveHalfPercent++
    if((recommended==='split')!==(best==='split'))m.wrongSplitChoice++
  }
}
const code=cards.map((_,i)=>32**i)
function run(d,u,h17) {
  const c=full(d)
  c[u]--
  let n=52*d-1,id=0
  const ban=u===1?10:u===10?1:0
  function remove(x){assert(c[x]>0);c[x]--;n--;id+=code[x-1]}
  function put(x){c[x]++;n++;id-=code[x-1]}
  function prob(x){
    const valid=n-c[ban]
    return c[x]*(valid-Number(x!==ban))/(valid*(n-1))
  }
  // The dealer's posterior hole is uniform over eligible remaining cards.
  // Cache by the removed multiset, separately for each upcard and rule.
  const dealerCache=new Map()
  function dealer(){
    let dist=dealerCache.get(id)
    if(dist)return dist
    dist=new Float64Array(6)
    function step(v,ace,k,mass,first) {
      const soft=ace&&v<=11,t=soft?v+10:v
      if(t>17||(t===17&&!(soft&&h17))){
        dist[t>21?0:t-16]+=mass
        return
      }
      const denom=first?k-c[ban]:k
      assert(denom>0)
      for(let x=1;x<=10;x++){
        if(!c[x]||(first&&x===ban))continue
        const w=mass*c[x]/denom
        c[x]--;step(v+x,ace||x===1,k-1,w,false);c[x]++
      }
    }
    step(u,u===1,n,1,true)
    assert(Math.abs(dist.reduce((a,b)=>a+b)-1)<1e-10)
    dealerCache.set(id,dist)
    return dist
  }
  function stand(t) {
    if(t>21)return -1
    const dist=dealer()
    let net=dist[0]
    for(let k=1;k<=5;k++)net+=dist[k]*Math.sign(t-k-16)
    return net
  }
  const dealers={rank:ranks[u],faceUp:true,id:'up',suit:'s'}
  const views=cards.map(x=>({rank:ranks[x],faceUp:true,suit:'c',id:'r'+x}))
  function policy(p,q,r,hands,funds=99) {
    const split=hands>1,low=p+q,soft=(p===1||q===1)&&low<=11
    const legal=allowed(p,q,r,split,hands,funds)
    const hand={cards:[views[p-1],{...views[q-1],id:'second'}],total:soft?low+10:low,isSoft:soft,
      betCents:1000,fromSplit:split,fromAceSplit:split&&p===1,splitCount:hands-1,blackjack:false,
      allowDouble:legal.includes('double'),allowSplit:legal.includes('split'),allowSurrender:legal.includes('surrender')}
    const state={stage:'playing',rules:r,dealerUpcard:dealers,hands:Array(hands).fill(hand),bankrollCents:funds*1000,focusedHandIndex:0}
    const rec=coach(state,hand)
    verify(rec,legal)
    return {pick:rec.action,legal}
  }
  // The chart uses just total and softness after a hit. Build this policy from the actual module.
  const rules={...standardRules,deckCount:d,hitSoft17:h17}
  const draws=new Map()
  function hitAgain(low,ace) {
    if(low>=21)return false
    const soft=ace&&low<=11,t=soft?low+10:low
    if(t>=21)return false
    const key=t+32*Number(soft)
    if(!draws.has(key)){
      const h={cards:[views[soft?0:1],views[1],views[2]],total:t,isSoft:soft,
        fromSplit:false,fromAceSplit:false,betCents:1000,allowDouble:false,allowSplit:false,allowSurrender:false}
      const action=coach({stage:'playing',rules,dealerUpcard:dealers,hands:[h],bankrollCents:99000},h).action
      assert(['hit','stand'].includes(action))
      draws.set(key,action==='hit')
    }
    return draws.get(key)
  }
  const hitCache=Array.from({length:64},()=>new Map())
  function hit(low,ace){
    const memo=hitCache[low+32*Number(ace)]
    const old=memo.get(id)
    if(old)return old
    let h=0,b=0,mass=0
    for(let x=1;x<=10;x++){
      if(!c[x])continue
      const w=prob(x);mass+=w
      const v=low+x,a=ace||x===1
      remove(x)
      const s=stand(a&&v<=11?v+10:v)
      b+=2*w*s
      h+=w*(hitAgain(v,a)?hit(v,a).hit:s)
      put(x)
    }
    assert(Math.abs(mass-1)<tiny)
    const result={hit:h,double:b}
    memo.set(id,result)
    return result
  }
  function plain(p,q,aceLock){
    const low=p+q,ace=p===1||q===1
    const t=ace&&low<=11?low+10:low
    const s={stand:stand(t)}
    if(aceLock||t===21)return s
    return {...s,...hit(low,ace)}
  }
  for(const p of cards){
    remove(p);remove(p)
    const valueCache=new Map()
    function values(){
      if(valueCache.has(id))return valueCache.get(id)
      const main=plain(p,p,false)
      const outcomes=[]
      for(const x of cards)if(c[x]){
        const w=prob(x)
        remove(x)
        outcomes.push({x,w,ev:plain(p,x,p===1)})
        put(x)
      }
      const data={main,outcomes}
      valueCache.set(id,data)
      return data
    }
    for(const das of flags)for(const dbl of doubles){
      const r={...rules,doubleAfterSplit:das,doubleRule:dbl}
      // Values at the cap, including the ordinary play of a repeated pair.
      const last=cards.map(q=>policy(p,q,r,4).pick)
      const capped=last[p-1]
      assert(!last.includes('split'))
      const broke=cards.map(q=>policy(p,q,r,4,0).pick)
      const vc=new Map()
      function single(){
        if(vc.has(id))return vc.get(id)
        const {main,outcomes}=values()
        let V=0,P=0,Y=0
        for(const {x,w,ev} of outcomes){
          const net=ev[last[x-1]]
          V+=w*net
          if(x===p){P=w;Y=net}
        }
        assert(Number.isFinite(V))
        const data={V,P,Y,base:main[capped],main}
        vc.set(id,data)
        return data
      }
      // m pending one-card hands, k spare split slots. By exchangeability,
      // marginalizing an unrestricted draw restores the original EV for other
      // hands. Subtract the pair branch and replace it with two new hands.
      function F(m,k){
        if(m===0)return 0
        const {V,P,Y}=single()
        if(!k||!P)return m*V
        const base=V-P*Y+F(m-1,k)
        remove(p)
        const change=F(m+1,k-1)-F(m-1,k)
        put(p)
        return base+P*change
      }
      // Track the cost of doubles and re-splits. All draws after a decision
      // within that hand marginalize out of the other hands. Condition only
      // on the card triggering a change of the remaining wager budget.
      const fundsCache=new Map()
      function funded(m,k,b){
        if(!m)return 0
        if(b>=m+2*k||(!das&&b>=k))return F(m,k)
        const key=m*100+k*10+b
        if(!fundsCache.has(key))fundsCache.set(key,new Map())
        const cache=fundsCache.get(key)
        if(cache.has(id))return cache.get(id)
        let net=0
        if(b===0) {
          for(const {x,w,ev} of values().outcomes)net+=m*w*ev[broke[x-1]]
        } else {
          net=funded(m-1,k,b)
          for(const {x,w,ev} of values().outcomes) {
            const action=k>0&&x===p?'split':last[x-1]
            if(action!=='split')net+=w*ev[action]
            if(action==='split'||action==='double'){
              remove(x)
              const changed=action==='split'?funded(m+1,k-1,b-1):funded(m-1,k,b-1)
              net+=w*(changed-funded(m-1,k,b))
              put(x)
            }
          }
        }
        cache.set(id,net)
        return net
      }
      for(const [cap,rsa] of caps){
        r.maxSplitHands=cap;r.resplitAces=rsa
        const resplit=cap>2&&policy(p,p,r,2).pick==='split'
        if(cap===4)assert.equal(resplit,policy(p,p,r,3).pick==='split')
        const profile=[d,h17?'H17':'S17',ranks[p],ranks[u],+das,dbl,cap,+rsa]
        const normal=d===6&&!h17&&das&&dbl==='any'&&cap===4&&!rsa
        function compare(h,siblings,rec,ev,ls,units) {
          const {legal,pick}=rec
          for(const a of legal)assert(Number.isFinite(ev[a]))
          let best=pick
          for(const a of legal)if(ev[a]>ev[best]+tiny)best=a
          const loss=ev[best]-ev[pick]
          const row=[...profile,+ls,h,siblings,pick,best,loss.toFixed(10),
            ...['hit','stand','double','split','surrender'].map(a=>legal.includes(a)?ev[a].toFixed(10):'')]
          if(h===1){
            if(limited){
              row.push(units)
              stats[units]??=metrics()
              keep(stats[units],loss,pick,best)
            }
            openings(row);keep(stats.opening,loss,pick,best)
            if(normal&&!ls)keep(stats.defaultOpening,loss,pick,best)
          }else{
            later(row);keep(stats.redraw,loss,pick,best)
            keep(legal.includes('split')?stats.canResplit:stats.capReached,loss,pick,best)
            if(normal)keep(stats.defaultRedraw,loss,pick,best)
          }
        }
        const ev={...single().main,split:F(2,resplit?cap-2:0),surrender:-0.5}
        for(const ls of flags)for(const units of limited?[1,2,3,4,5,6,7,8]:[8]){
          const split=units<2?null:limited?funded(2,resplit?cap-2:0,units-2):ev.split
          compare(1,'',policy(p,p,{...r,lateSurrender:ls},1,units-1),{...ev,split},ls,units)
        }
        if(quick)continue
        // Immediate resplit states. Non-pair siblings cancel from all choices.
        // Deduct any opportunity lost by consuming a split slot another pair would use.
        function redraw(h,sibs){
          const left=cap-h
          const lock=p===1
          if(lock&&(!rsa||!left))return
          const rec=policy(p,p,r,h)
          const {base,main,V}=single()
          const ev={...main}
          if(left){
            const pending=sibs.filter(x=>x===p).length
            let split=F(2,resplit?left-1:0)
            if(pending&&resplit){
              if(left===1)split=base
              else {assert(pending===1&&left===2);split=4*V-F(2,1)}
            }
            ev.split=split
          }
          compare(h,sibs.map(x=>ranks[x]).join(''),rec,ev,false)
        }
        if(c[p]>0){
          remove(p)
          for(const x of cards)if(c[x]){
            remove(x)
            redraw(2,[x])
            if(cap>2&&(p!==1||rsa)&&c[p]>0){
              remove(p)
              for(const y of cards)if(y>=x&&c[y]){
                remove(y);redraw(3,[x,y]);put(y)
              }
              put(p)
            }
            put(x)
          }
          put(p)
        }
      }
    }
    put(p);put(p)
  }
  assert.equal(id,0)
}
for(const d of decks)for(const h of flags){
  for(const u of cards)run(d,u,h)
  console.log(d,h?'H17':'S17',stats.opening.checked,stats.redraw.checked)
}
openings();later();save(limited?'budget-summary':quick?'opening-summary':'summary',stats);console.log(stats)
