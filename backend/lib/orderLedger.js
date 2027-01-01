/**
 * Single-server durable invoice ledger. Stock and order state are replaced together
 * using an atomic same-directory rename. Never share this file between processes.
 * Only server-catalog products are eligible; browser inventory is a separate demo.
 */
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

class OrderError extends Error {
  constructor(message, status = 409) { super(message); this.status = status; }
}

function createOrderLedger(file, initialStock) {
  let state = { stock: { ...initialStock }, orders: {} };
  if (file && fs.existsSync(file)) state = JSON.parse(fs.readFileSync(file, 'utf8'));
  const persist = next => {
    if (!file) throw new OrderError('Order confirmation is not configured.', 503);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.' + randomUUID() + '.tmp';
    try {
      const fd = fs.openSync(tmp, 'wx', 0o600);
      try { fs.writeFileSync(fd, JSON.stringify(next)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, file);
      state = next;
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
  };
  const find = id => {
    if (!Object.hasOwn(state.orders,id)) throw new OrderError('Order draft not found.',404);
    return state.orders[id];
  };
  const register = (id, documentNumber, items, verified, requiresApproval) => {
    if (Object.hasOwn(state.orders,id)) return state.orders[id];
    const quantities = {};
    let valid = verified === true && Array.isArray(items);
    for (const item of items || []) {
      if (item.type !== 'product') continue;
      if (!Object.hasOwn(state.stock,item.id) || !Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
        valid = false; continue;
      }
      quantities[item.id] = (quantities[item.id] || 0) + item.quantity;
      if (!Number.isSafeInteger(quantities[item.id])) valid = false;
    }
    // Services do not consume stock, but an empty invoice may not be confirmed.
    if (!items?.length) valid = false;
    const order = { id, documentNumber, quantities, verified:valid,
      status: !valid ? 'review_failed' : requiresApproval ? 'pending_approval' : 'ready_to_confirm' };
    persist({ ...state, orders:{...state.orders,[id]:order} });
    return order;
  };
  const decision = (id, approved) => {
    const order = find(id);
    if (order.status !== 'pending_approval') throw new OrderError('Order is not awaiting owner approval.');
    const updated = {...order,status:approved ? 'ready_to_confirm' : 'denied'};
    persist({...state,orders:{...state.orders,[id]:updated}});
    return updated;
  };
  const confirm = id => {
    const order = find(id);
    if (order.status === 'confirmed') return order;
    if (!order.verified || order.status !== 'ready_to_confirm') throw new OrderError('Order is not verified and approved for confirmation.');
    const stock = {...state.stock};
    for (const [productId,quantity] of Object.entries(order.quantities)) {
      if (stock[productId] < quantity) throw new OrderError('Insufficient stock for ' + productId + '; no stock was changed.');
    }
    for (const [productId,quantity] of Object.entries(order.quantities)) stock[productId] -= quantity;
    const updated = {...order,status:'confirmed',confirmedAt:new Date().toISOString()};
    persist({stock,orders:{...state.orders,[id]:updated}});
    return updated;
  };
  return { register, decision, confirm, getStock: id => state.stock[id] ?? null, getOrder: find };
}

module.exports = { createOrderLedger, OrderError };
