import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const server=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true}})
const load=name=>server.ssrLoadModule('/src/game/'+name+'.ts')
export const {standardRules}=await load('casinoRules')
export const {recommendBasicStrategy:coach}=await load('strategy/basicStrategy')
export const {createPublicGameState:state}=await load('strategy/publicGameState')
export const {snapshotGame,createGame,beginHand,availableActions,playAction}=await load('blackjack')
await server.close()
export const out='split-audit/output/'
mkdirSync(out,{recursive:true})
export const ranks=' A23456789T', cards=[1,2,3,4,5,6,7,8,9,10], decks=[1,2,4,6,8], flags=[false,true]
export const caps=[[2,false],[3,false],[3,true],[4,false],[4,true]]
export const doubles=['any','9-11','10-11']
export const full=d=>[0,...cards.map(c=>d*(c===10?16:4))]
export function allowed(p,q,r,split,n,funds=99) {
  const aceLock=split&&p===1
  const actions=aceLock?['stand']:['hit','stand']
  const sum=p+q, soft=(p===1||q===1)&&sum<=11
  if(funds>=1){
    if(!aceLock&&(!split||r.doubleAfterSplit)&&(r.doubleRule==='any'||
       (!soft&&sum>=parseInt(r.doubleRule)&&sum<=11)))actions.push('double')
    if(p===q&&n<r.maxSplitHands&&(!aceLock||r.resplitAces))actions.push('split')
  }
  if(!split&&r.lateSurrender)actions.push('surrender')
  return actions
}
export function verify(rec,actions) {
  assert.equal([rec.action,...rec.legalAlternatives].sort().join(),actions.slice().sort().join())
}
export function save(name,obj){
  writeFileSync(out+name+'.json',JSON.stringify(obj,null,2)+'\n')
}
