import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {hashPassword} from './auth.js';
import {HttpError,text,integer} from './validation.js';
export const CATEGORIES=['Vegetables','Fresh fruits','Dairy & eggs','Meat & seafood','Bakery','Pantry','Drinks','Snacks'];
export const STATUSES=['Placed','Preparing','Out for delivery','Delivered'];
export function vietnamDate(date=new Date()) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export function vietnamTimestamp() { return new Date(Date.now()+7*3600000).toISOString().replace('Z','+07:00'); }
export async function openStore(filename,{adminEmail='admin@freshcart.local',adminPassword='FreshCart123!'}={}) {
  if(filename!==':memory:')mkdirSync(dirname(filename),{recursive:true});
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=15000;');
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const store={
    db,
    get(sql,...params){return db.prepare(sql).get(...params);},
    all(sql,...params){return db.prepare(sql).all(...params);},
    run(sql,...params){return db.prepare(sql).run(...params);},
    transaction(fn){
      db.exec('BEGIN IMMEDIATE');
      try{const result=fn();db.exec('COMMIT');return result;}
      catch(error){db.exec('ROLLBACK');throw error;}
    },
    close(){db.close();}
  };
  if(!store.get("SELECT id FROM users WHERE role='admin'"))store.run('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)','FreshCart Admin',adminEmail.toLowerCase(),await hashPassword(adminPassword),'admin');
  return store;
}
export function ensureSlots(store) {
  const date=vietnamDate();
  store.transaction(()=>{
    for(let offset=1;offset<=7;offset++){
      const next=new Date(`${date}T12:00:00+07:00`);next.setTime(next.getTime()+offset*86400000);
      for(const time of ['09:00–12:00','12:00–15:00','15:00–18:00'])store.run('INSERT OR IGNORE INTO delivery_slots(date,time,capacity) VALUES(?,?,8)',vietnamDate(next),time);
    }
  });
}
export function deliverySlots(store) {
  ensureSlots(store);
  return store.all('SELECT s.*,(SELECT COUNT(*) FROM orders o WHERE o.slot_id=s.id) AS booked FROM delivery_slots s WHERE date>? ORDER BY date,id',vietnamDate());
}
export function updateSlot(store,id,data) {
  const capacity=integer(data.capacity,'Capacity',0,100);
  store.transaction(()=>{
    const row=store.get('SELECT id FROM delivery_slots WHERE id=?',id);
    const booked=store.get('SELECT COUNT(*) AS count FROM orders WHERE slot_id=?',id).count;
    if(!row||capacity<booked)throw new HttpError('Capacity cannot be lower than existing bookings, and the slot must exist.');
    store.run('UPDATE delivery_slots SET capacity=? WHERE id=?',capacity,id);
  });
  return {success:true};
}
export function createOrder(store,userId,data) {
  const address=text(data,'address',500),phone=text(data,'phone',30),name=text(data,'name',80),token=text(data,'checkout_token',100);
  if(!/^[+\d\s().-]{7,30}$/.test(phone))throw new HttpError('Please enter a valid phone number.');
  const slotId=integer(data.slot_id,'Delivery slot',1),substitution=data.substitution??'refund';
  if(!['refund','replace'].includes(substitution))throw new HttpError('Choose a valid substitution preference.');
  if(!Array.isArray(data.items)||!data.items.length||data.items.length>100)throw new HttpError('Your cart must contain between 1 and 100 different products.');
  const quantities=new Map();
  for(const item of data.items){
    if(!item||typeof item!=='object'||Array.isArray(item))throw new HttpError('Invalid cart item.');
    const id=integer(item.product_id,'Product ID',1),quantity=integer(item.quantity,'Quantity',1,99);
    const total=(quantities.get(id)||0)+quantity;
    if(total>99)throw new HttpError('You can order at most 99 of each product.');
    quantities.set(id,total);
  }
  return store.transaction(()=>{
    const existing=store.get('SELECT id FROM orders WHERE user_id=? AND checkout_token=?',userId,token);
    if(existing)return {id:existing.id,repeated:true};
    const slot=store.get('SELECT * FROM delivery_slots WHERE id=?',slotId);
    const booked=store.get('SELECT COUNT(*) AS count FROM orders WHERE slot_id=?',slotId).count;
    if(!slot||slot.date<=vietnamDate()||booked>=slot.capacity)throw new HttpError('That delivery slot is unavailable. Please choose another.',409);
    let subtotal=0;const lines=[];
    for(const [id,quantity]of quantities){
      const product=store.get('SELECT * FROM products WHERE id=? AND active=1',id);
      if(!product||product.stock<quantity)throw new HttpError(`${product?.name||'A product'} is no longer available in that quantity. Please update your cart.`,409);
      subtotal+=product.price_cents*quantity;lines.push([product,quantity]);
    }
    const delivery=subtotal>=3500?0:399;
    const order=store.run('INSERT INTO orders(user_id,name,address,phone,slot_id,substitution,subtotal_cents,delivery_cents,total_cents,status,checkout_token,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',userId,name,address,phone,slotId,substitution,subtotal,delivery,subtotal+delivery,'Placed',token,vietnamTimestamp());
    const orderId=Number(order.lastInsertRowid);
    for(const [p,quantity]of lines){
      store.run('INSERT INTO order_items(order_id,product_id,name,unit,image,price_cents,quantity) VALUES(?,?,?,?,?,?,?)',orderId,p.id,p.name,p.unit,p.image,p.price_cents,quantity);
      store.run('UPDATE products SET stock=stock-? WHERE id=?',quantity,p.id);
    }
    return {id:orderId};
  });
}
export function listOrders(store,userId,admin=false) {
  const sql='SELECT o.*,s.date AS delivery_date,s.time AS delivery_time,u.email FROM orders o JOIN delivery_slots s ON s.id=o.slot_id JOIN users u ON u.id=o.user_id';
  const rows=admin?store.all(sql+' ORDER BY o.id DESC'):store.all(sql+' WHERE o.user_id=? ORDER BY o.id DESC',userId);
  return rows.map(row=>{const {checkout_token,...order}=row;return {...order,items:store.all('SELECT * FROM order_items WHERE order_id=?',order.id)};});
}
export function updateOrder(store,id,status) {
  const order=store.get('SELECT status FROM orders WHERE id=?',id);
  if(!order)throw new HttpError('Order not found.',404);
  const current=STATUSES.indexOf(order.status);
  if(current<0||current===STATUSES.length-1||status!==STATUSES[current+1])throw new HttpError('Orders must progress one step at a time.');
  const result=store.run('UPDATE orders SET status=? WHERE id=? AND status=?',status,id,order.status);
  if(!result.changes)throw new HttpError('The order was updated elsewhere. Refresh and try again.',409);
  return {success:true};
}
export function summary(store) {
  const totals=store.get("SELECT COUNT(*) AS orders,COALESCE(SUM(total_cents),0) AS revenue_cents,COALESCE(SUM(CASE WHEN status != 'Delivered' THEN 1 ELSE 0 END),0) AS pending FROM orders");
  return {...totals,
    low_stock:store.get('SELECT COUNT(*) AS count FROM products WHERE active=1 AND stock<10').count,
    bestsellers:store.all('SELECT name,SUM(quantity) AS quantity,SUM(price_cents*quantity) AS revenue_cents FROM order_items GROUP BY product_id,name ORDER BY quantity DESC LIMIT 5'),
    daily:store.all('SELECT substr(created_at,1,10) AS date,SUM(total_cents) AS revenue_cents FROM orders GROUP BY date ORDER BY date DESC LIMIT 7').reverse()
  };
}
