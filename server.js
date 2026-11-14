import http from 'node:http';
import {createReadStream,existsSync} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve,dirname,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hashPassword,verifyPassword,token,safeEqual} from './lib/auth.js';
import {HttpError,text,productValues} from './lib/validation.js';
import {openStore,CATEGORIES,deliverySlots,updateSlot,createOrder,listOrders,updateOrder,summary} from './lib/store.js';
import {fetchCatalog,fetchProduct,syncCatalog} from './lib/catalog.js';
const ROOT=dirname(fileURLToPath(import.meta.url));
if(existsSync(resolve(ROOT,'.env')))process.loadEnvFile(resolve(ROOT,'.env'));
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon'};
const COOKIE='freshcart_session';

async function readJson(req) {
  if(!req.headers['content-type']?.toLowerCase().includes('application/json'))throw new HttpError('Please send JSON with Content-Type application/json.',415);
  let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>1000000)throw new HttpError('The request is too large.',413);chunks.push(chunk);}
  let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new HttpError('Please send valid JSON.');}
  if(!data||typeof data!=='object'||Array.isArray(data))throw new HttpError('Please send a JSON object.');
  return data;
}
function isUniqueError(error) {return String(error.message).includes('UNIQUE constraint failed');}

export async function createApp(options={}) {
  const settings={database:process.env.DATABASE_PATH?resolve(ROOT,process.env.DATABASE_PATH):resolve(ROOT,'instance/freshcart.sqlite'),
    adminEmail:process.env.ADMIN_EMAIL||'admin@freshcart.local',adminPassword:process.env.ADMIN_PASSWORD||'FreshCart123!',
    cookieSecure:process.env.COOKIE_SECURE==='true',autoImport:true,fetcher:fetch,sessionTTL:12*3600000,...options};
  const store=await openStore(settings.database,settings);
  if(settings.autoImport&&!store.get('SELECT id FROM products WHERE active=1 LIMIT 1')){
    try{syncCatalog(store,await fetchCatalog(settings.fetcher));}catch{console.warn('Initial DummyJSON import unavailable. Retry from Dashboard → Import products.');}
  }
  const sessions=new Map();
  const timer=setInterval(()=>{for(const [id,session]of sessions)if(session.expires<=Date.now())sessions.delete(id);},60000);timer.unref();
  function newSession(res,userId=null) {
    const id=token(),value={csrf:token(),userId,expires:Date.now()+settings.sessionTTL};sessions.set(id,value);
    res.setHeader('Set-Cookie',`${COOKIE}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(settings.sessionTTL/1000)}${settings.cookieSecure?'; Secure':''}`);
    return {id,value};
  }
  function getSession(req,res) {
    const id=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
    const value=id?sessions.get(id):null;
    if(value&&value.expires>Date.now())return {id,value};
    if(id)sessions.delete(id);
    return newSession(res);
  }
  const userFor=session=>session.userId?store.get('SELECT id,name,email,role FROM users WHERE id=?',session.userId)||null:null;
  const requireUser=(session,admin=false)=>{
    const user=userFor(session);if(!user)throw new HttpError('Please sign in to continue.',401);
    if(admin&&user.role!=='admin')throw new HttpError('Administrator access is required.',403);
    return user;
  };
  function sendJson(res,data,status=200) {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
  async function api(req,res,path) {
    let session=getSession(req,res);const method=req.method;
    const write=['POST','PATCH','DELETE','PUT'].includes(method);
    if(write&&!safeEqual(session.value.csrf,req.headers['x-csrf-token']))throw new HttpError('Your session expired. Refresh the page and try again.',403);
    if(path==='/api/session'&&method==='GET')return sendJson(res,{user:userFor(session.value),csrf:session.value.csrf,categories:CATEGORIES,import_enabled:true,catalog_provider:'DummyJSON'});
    if(path==='/api/auth/register'&&method==='POST'){
      const data=await readJson(req),name=text(data,'name',80),email=text(data,'email',254).toLowerCase(),password=text(data,'password',128);
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new HttpError('Please enter a valid email address.');
      if(password.length<8)throw new HttpError('Choose a password with at least 8 characters.');
      const hash=await hashPassword(password);let result;
      try{result=store.run('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)',name,email,hash,'customer');}
      catch(error){if(isUniqueError(error))throw new HttpError('An account with that email already exists.',409);throw error;}
      sessions.delete(session.id);session=newSession(res,Number(result.lastInsertRowid));
      return sendJson(res,{user:userFor(session.value),csrf:session.value.csrf},201);
    }
    if(path==='/api/auth/login'&&method==='POST'){
      const data=await readJson(req),email=text(data,'email',254).toLowerCase(),password=text(data,'password',128);
      const user=store.get('SELECT * FROM users WHERE email=?',email);
      if(!user||!await verifyPassword(user.password,password))throw new HttpError('Email or password is incorrect.',401);
      sessions.delete(session.id);session=newSession(res,user.id);
      return sendJson(res,{user:userFor(session.value),csrf:session.value.csrf});
    }
    if(path==='/api/auth/logout'&&method==='POST'){
      sessions.delete(session.id);session=newSession(res);return sendJson(res,{csrf:session.value.csrf});
    }
    if(path==='/api/products'&&method==='GET')return sendJson(res,{products:store.all('SELECT * FROM products WHERE active=1 ORDER BY id')});
    if(path==='/api/delivery-slots'&&method==='GET')return sendJson(res,{slots:deliverySlots(store)});
    if(path==='/api/orders'&&method==='GET'){
      const user=requireUser(session.value);return sendJson(res,{orders:listOrders(store,user.id)});
    }
    if(path==='/api/orders'&&method==='POST'){
      const user=requireUser(session.value),data=await readJson(req),result=createOrder(store,user.id,data);return sendJson(res,result,result.repeated?200:201);
    }
    if(path.startsWith('/api/admin/')){
      const user=requireUser(session.value,true);
      if(path==='/api/admin/products'&&method==='POST'){
        const values=productValues(await readJson(req),CATEGORIES);
        if(values[8]&&store.get('SELECT id FROM products WHERE source_id=? AND active=1',values[8]))throw new HttpError('This API product is already imported. Edit the existing product instead.',409);
        const result=store.run('INSERT INTO products(name,category,unit,image,price_cents,old_price_cents,stock,description,source_id,source_price_cents,source_currency) VALUES(?,?,?,?,?,?,?,?,?,?,?)',...values);
        return sendJson(res,{id:Number(result.lastInsertRowid)},201);
      }
      let match=path.match(/^\/api\/admin\/products\/(\d+)$/);
      if(match&&['PATCH','DELETE'].includes(method)){
        const id=Number(match[1]);
        if(!store.get('SELECT id FROM products WHERE id=? AND active=1',id))throw new HttpError('Product not found.',404);
        if(method==='DELETE')store.run('UPDATE products SET active=0 WHERE id=?',id);
        else{
          const values=productValues(await readJson(req),CATEGORIES);
          store.run('UPDATE products SET name=?,category=?,unit=?,image=?,price_cents=?,old_price_cents=?,stock=?,description=?,source_id=?,source_price_cents=?,source_currency=? WHERE id=?',...values,id);
        }
        return sendJson(res,{success:true});
      }
      if(path==='/api/admin/catalog-sync'&&method==='POST')return sendJson(res,syncCatalog(store,await fetchCatalog(settings.fetcher)));
      if(path==='/api/admin/import-preview'&&method==='POST'){
        const identifier=text(await readJson(req),'identifier',2000);return sendJson(res,{product:await fetchProduct(identifier,settings.fetcher)});
      }
      if(path==='/api/admin/orders'&&method==='GET')return sendJson(res,{orders:listOrders(store,user.id,true)});
      match=path.match(/^\/api\/admin\/orders\/(\d+)$/);
      if(match&&method==='PATCH')return sendJson(res,updateOrder(store,Number(match[1]),(await readJson(req)).status));
      match=path.match(/^\/api\/admin\/delivery-slots\/(\d+)$/);
      if(match&&method==='PATCH')return sendJson(res,updateSlot(store,Number(match[1]),await readJson(req)));
      if(path==='/api/admin/summary'&&method==='GET')return sendJson(res,summary(store));
    }
    throw new HttpError('That API endpoint could not be found.',404);
  }
  async function staticFile(req,res,path) {
    if(!['GET','HEAD'].includes(req.method))throw new HttpError('Method not allowed.',405);
    let filename;
    if(path==='/'||path==='/templates/index.html')filename=resolve(ROOT,'templates/index.html');
    else if(path.startsWith('/static/')){
      filename=resolve(ROOT,'.'+path);
      if(!filename.startsWith(resolve(ROOT,'static')+sep))throw new HttpError('Not found.',404);
    }else throw new HttpError('Not found.',404);
    let info;try{info=await stat(filename);}catch{throw new HttpError('Not found.',404);}
    if(!info.isFile())throw new HttpError('Not found.',404);
    res.writeHead(200,{'Content-Type':MIME[extname(filename)]||'application/octet-stream','Content-Length':info.size,'Cache-Control':'no-cache'});
    if(req.method==='HEAD')return res.end();
    const stream=createReadStream(filename);stream.on('error',()=>res.destroy());stream.pipe(res);
  }
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','SAMEORIGIN');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    try{
      let path;try{path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{throw new HttpError('Invalid URL.');}
      if(path.startsWith('/api/'))await api(req,res,path);else await staticFile(req,res,path);
    }catch(error){
      if(res.headersSent){res.destroy();return;}
      if(!(error instanceof HttpError))console.error('FreshCart request failed:',error.message);
      sendJson(res,{error:error instanceof HttpError?error.message:'The server could not complete this request. Please try again.'},error.status||500);
    }
  });
  server.requestTimeout=45000;server.headersTimeout=15000;
  server.on('close',()=>{clearInterval(timer);sessions.clear();store.close();});
  return {server,store};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {server}=await createApp();
  const port=Number(process.env.PORT||5050);
  server.on('error',error=>{console.error(error.code==='EADDRINUSE'?`Port ${port} is in use. Stop the other app or set PORT in .env.`:error.message);process.exitCode=1;server.close();});
  server.listen(port,'127.0.0.1',()=>console.log(`FreshCart is running at http://127.0.0.1:${port}\nJavaScript + Node.js. Press Ctrl+C to stop.`));
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close());
}
