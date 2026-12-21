import { payoutRate, type Payout } from './game/casinoRules'
import { analyzeEvenMoney } from './game/strategy/insuranceAnalysis'

const dollars=(x:number)=>(x<0?'−':'')+'$'+(Math.abs(x)/100).toFixed(2)
const percent=(v:number)=>(100*v).toFixed(3)+'%'

export function InsurancePanel({probability:p,bet,payout,natural,bankroll}:{
  probability:number;bet:number;payout:Payout;natural:boolean;bankroll:number
}){
  const rate=payoutRate(payout)
  const ev=(3*p-1)/2
  const tie=Math.abs(ev)<1e-13
  const loseOption=Math.floor(bankroll/bet)>Math.floor((bankroll-bet/2)/bet)
  const both=analyzeEvenMoney(p,rate)
  return <section className="joint-panel insurance-math" aria-label="Insurance returns">
    <div className="joint-title">Insurance · {dollars(bet/2)} side bet</div>
    <div className="count-row"><span>Chance of a ten</span><strong>{percent(p)}</strong></div>
    <div className="count-row"><span>Mean side profit</span><strong>{dollars(tie?0:ev*bet)}</strong></div>
    <p>{tie?'Exactly one third. Both choices have the same side-bet value. The coach declines.':
      'Risk '+dollars(bet/2)+' to win '+dollars(bet)+'. The chance of a ten is '+(ev>0?'above':'below')+' one third, so the side bet has '+(ev>0?'positive':'negative')+' expected value.'}</p>
    <details>
      <summary>Show mathematics</summary>
      <p>Let p be the chance the hole is worth ten. A win pays two side bets and a loss costs one. The mean return per side bet is 2p − (1 − p) = 3p − 1, or {percent(tie?0:2*ev)}. Each dollar amount is rounded separately.</p>
    </details>
    {natural ? <>
      <div className="joint-title">Your natural · net profit at {payout}</div>
      <div className="joint-values">
        <span>Dealer</span><span>Insure</span><span>Decline</span>
        <div><span>Blackjack</span><span>{dollars(bet)}</span><span>$0.00</span></div>
        <div><span>No blackjack</span><span>{dollars((rate-.5)*bet)}</span><span>{dollars(rate*bet)}</span></div>
        <div className="joint-best"><span>Mean</span><span>{dollars(both.insuranceExpectedValuePerMainWager*bet)}</span><span>{dollars(both.declineExpectedValuePerMainWager*bet)}</span></div>
      </div>
      <p>{rate===1.5?'Insurance locks in even money on this natural.':'At 6:5 insurance leaves two possible profits. It cannot guarantee even money.'}</p>
    </>:<>
      <p>The comparison covers insurance alone. The main hand is separate.</p>
      {loseOption&&bankroll<7.5*bet&&<p className="joint-limit">Losing insurance leaves one fewer full bet for doubles or splits. The side-bet comparison excludes this cost.</p>}
    </>}
  </section>
}
