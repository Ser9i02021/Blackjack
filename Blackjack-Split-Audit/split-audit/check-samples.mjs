// Run after pairs.mjs (with and without --bankroll) and simulate.mjs.
import {readFileSync,createReadStream} from 'node:fs'
import {createInterface} from 'node:readline'
import {out,save} from './common.mjs'
import assert from 'node:assert/strict'
const cases=JSON.parse(readFileSync(out+'simulation.json'))
const key=(d,rule,p,u,das,dbl,cap,rsa,siblings,units)=>[d,rule,p,u,das,dbl,cap,rsa,siblings,units].join('|')
const targets=new Map(cases.map(x=>[key(x.d,x.dealer,x.pair,x.up,x.DAS,x.doubleRule,x.maxHands,x.RSA,x.siblings,x.units),x]))
for(const name of ['bankroll','redrawn-pairs']){
 const input=createReadStream(out+name+'.csv')
 const lines=createInterface({input,crlfDelay:Infinity})
 for await(const line of lines){
   const v=line.split(',')
   if(v[8]!=='0')continue
   const match=targets.get(key(...v.slice(0,8),v[10],v[19]||8))
   if(!match)continue
   assert(v[17]!==''&&v[match.alternative==='hit'?14:15]!=='')
   const exact=+v[17]-Number(v[match.alternative==='hit'?14:15])
   match.exactGap=exact
   match.z=(match.difference-exact)/(match.se||1e-10)
 }
}
save('cross-check',cases)
console.log('Cases',cases.length,'largest absolute z',Math.max(...cases.map(x=>Math.abs(x.z))))
for(const x of cases)assert(Math.abs(x.z)<3.5,JSON.stringify(x))
