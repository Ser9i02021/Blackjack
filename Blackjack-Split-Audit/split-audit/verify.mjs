// Compare the current coach with a saved opening EV grid. Safe when the
// candidate changes opening decisions and keeps all continuations fixed.
import {createInterface} from 'node:readline'
import {createReadStream} from 'node:fs'
import {coach,standardRules,ranks,allowed,verify,save,out} from './common.mjs'
const counters={checked:0,different:0,changed:0,worst:0,examples:[]}
const lines=createInterface({input:createReadStream(process.argv[2]||out+'bankroll.csv'),crlfDelay:Infinity})
for await (const line of lines) {
  const [d,h,p,u,das,dbl,cap,rsa,ls,,,before,best,,hit,stand,double,split,surrender,units]=line.split(',')
  if(d==='decks')continue
  const pair=ranks.indexOf(p)
  const rules={...standardRules,deckCount:+d,hitSoft17:h==='H17',maxSplitHands:+cap,
    doubleAfterSplit:das==='1',doubleRule:dbl,resplitAces:rsa==='1',lateSurrender:ls==='1'}
  const legal=allowed(pair,pair,rules,false,1,+units-1)
  const hand={cards:[{rank:p,suit:'s',faceUp:true,id:'a'},{rank:p,suit:'c',faceUp:true,id:'b'}],
    total:p==='A'?12:2*pair,isSoft:p==='A',fromSplit:false,fromAceSplit:false,betCents:1000,
    allowSplit:true,allowDouble:allowed(pair,pair,rules,false,1).includes('double'),allowSurrender:ls==='1'}
  const result=coach({stage:'playing',rules,hands:[hand],dealerUpcard:{rank:u},bankrollCents:(units-1)*1000},hand)
  verify(result,legal)
  counters.checked++
  if(before!==result.action)counters.changed++
  const ev={hit,stand,double,split,surrender}
  const loss=ev[best]-ev[result.action]
  if(loss>1e-9){
    counters.different++;counters.worst=Math.max(counters.worst,loss)
    if(counters.examples.length<5)counters.examples.push({line,move:result.action})
  }
}
save('comparison',counters)
console.log(counters)
if(counters.different||counters.checked!==480000)process.exitCode=1
