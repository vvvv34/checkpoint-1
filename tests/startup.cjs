// Checks HTML entry points, deferred script URLs, and catalog startup through the static server.
/* Verify real HTML script URLs and startup, rather than evaluating files by hand. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const { fetchGroceries }=require('./storefront-fixture.cjs');
const {JSDOM,VirtualConsole}=require(process.env.FRESHCART_JSDOM_PATH||'jsdom');
const base=process.env.FRESHCART_TEST_URL||'http://127.0.0.1:5050';
(async()=>{
  const pages=['/index.html',...fs.readdirSync('pages').filter(name=>name.endsWith('.html')).map(name=>'/pages/'+name)];
  // Check every HTML file and resolve script URLs using the document base.
  for(const page of pages){
    const response=await fetch(base+page);assert.equal(response.status,200,page);
    const html=await response.text();
    const basePath=html.includes('<base href="../"')?new URL('../',base+page):new URL(page,base);
    for(const [,src]of html.matchAll(/<script[^>]*src="([^"]+)"/g)){
      const asset=await fetch(new URL(src,basePath));assert.equal(asset.status,200,page+': '+src);
      assert.match(asset.headers.get('content-type'),/javascript/);
    }
  }
  const errors=[];const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.message));
  // Check that home and products render from the real script files with a simulated API.
  for(const path of ['/','/pages/products.html']){
    const dom=await JSDOM.fromURL(base+path,{resources:'usable',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole,beforeParse(w){
      w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
      w.fetch=fetchGroceries;
    }});
    try{
      const end=Date.now()+10000;
      while(!dom.window.document.querySelector('.product-card')&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,25));
      assert.ok(dom.window.document.querySelector('.product-card'),path+': catalog did not render: '+dom.window.document.querySelector('#main').textContent);
      assert.equal(dom.window.document.querySelector('.initial-loading'),null);
      if(path==='/'){dom.window.location.hash='#/shop';const limit=Date.now()+3000;while(!dom.window.document.querySelector('#shop-grid')&&Date.now()<limit)await new Promise(resolve=>setTimeout(resolve,20));assert.ok(dom.window.document.querySelector('#shop-grid'),'Hash navigation must render without a template loader');}
    }finally{dom.window.close();}
  }
  assert.deepEqual(errors,[]);
  console.log(`PASS: script URLs on ${pages.length} pages, real resource loading and catalog startup on home and products`);
})().catch(error=>{console.error(error);process.exitCode=1;});
