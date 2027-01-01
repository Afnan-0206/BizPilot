import { useState } from 'react';
import { updateOrder } from '../services/api';

const labels = {
  review_failed: 'Automated review failed',
  pending_approval: 'Awaiting owner approval',
  ready_to_confirm: 'Ready for explicit confirmation',
  denied: 'Owner declined — no stock committed',
  confirmed: 'Confirmed — server inventory committed',
};

export default function OrderConfirmation({ order }) {
  const [status,setStatus] = useState(order.status);
  const [token,setToken] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function send(action,body) {
    setBusy(true); setError('');
    try { const result = await updateOrder(order.id,token,action,body); setStatus(result.status); }
    catch (e) { setError(e.message); }
    finally {setBusy(false);}
  }
  const terminal = ['confirmed','denied','review_failed'].includes(status);
  return <section aria-label="Order confirmation" style={{padding:14,borderBottom:'1px solid var(--border-subtle)',display:'grid',gap:8,fontSize:13}}>
    <strong>Owner confirmation · server catalog only</strong>
    <span role="status">{labels[status] || status}</span>
    <p style={{margin:0}}>{status === 'confirmed' ? 'Stock commitment recorded. The invoice remains a draft; no message or payment was sent.' : 'Review this invoice first. Only Confirm order deducts stock. This does not send the invoice or take payment.'}</p>
    {!terminal && <>
      <label>Owner authorization token
        <input className="input-field" type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value)} style={{display:'block',width:'100%',padding:8,marginTop:4,color:'var(--text-primary)',background:'var(--bg-input)'}} />
      </label>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <button disabled={busy || !token} className="btn-ghost" onClick={()=>send(null)}>Refresh order status</button>
        {status === 'pending_approval' && <>
          <button disabled={busy || !token} className="btn-primary" onClick={()=>send('decision',{approved:true})}>Approve pending invoice</button>
          <button disabled={busy || !token} className="btn-ghost" onClick={()=>send('decision',{approved:false})}>Decline</button>
        </>}
        {status === 'ready_to_confirm' && <button disabled={busy || !token} className="btn-primary" onClick={()=>send('confirm',{confirm:true})}>Confirm order and deduct stock</button>}
      </div>
    </>}
    {error && <p role="alert" style={{margin:0,color:'var(--danger, #d97706)'}}>{error}</p>}
  </section>;
}
