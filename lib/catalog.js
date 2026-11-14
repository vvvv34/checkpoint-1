import {HttpError} from './validation.js';
export const CATEGORY_MAP = {
  Apple:['Fresh fruits','1 piece'],Strawberry:['Fresh fruits','250 g'],Kiwi:['Fresh fruits','1 piece'],Lemon:['Fresh fruits','1 piece'],Mulberry:['Fresh fruits','125 g'],
  Eggs:['Dairy & eggs','6 eggs'],Milk:['Dairy & eggs','1 litre'],'Ice Cream':['Dairy & eggs','1 tub'],
  'Beef Steak':['Meat & seafood','250 g'],'Chicken Meat':['Meat & seafood','500 g'],'Fish Steak':['Meat & seafood','250 g'],
  Cucumber:['Vegetables','1 piece'],'Green Bell Pepper':['Vegetables','1 piece'],'Green Chili Pepper':['Vegetables','100 g'],Potatoes:['Vegetables','1 kg'],'Red Onions':['Vegetables','500 g'],
  Juice:['Drinks','1 bottle'],'Soft Drinks':['Drinks','1 bottle'],Water:['Drinks','1 bottle'],
  'Cooking Oil':['Pantry','1 bottle'],'Honey Jar':['Pantry','1 jar'],'Nescafe Coffee':['Pantry','1 jar'],Rice:['Pantry','1 bag']
};
export function normalizeProduct(item) {
  if(!item||item.category!=='groceries'||!Object.hasOwn(CATEGORY_MAP,item.title))throw new HttpError('Choose a supported grocery product from DummyJSON.');
  const image=Array.isArray(item.images)?item.images.find(value=>typeof value==='string'&&value.startsWith('https://cdn.dummyjson.com/')):null;
  const price=Number(item.price);
  if(!image||!Number.isFinite(price)||price<=0||price>100000||!Number.isInteger(item.id)||!Number.isInteger(item.stock)||item.stock<0)throw new HttpError('The grocery API returned invalid product data.',502);
  const [category,unit]=CATEGORY_MAP[item.title];
  return {source_id:`dummyjson:${item.id}`,name:item.title,category,unit,image,price_cents:Math.round(price*100),stock:Math.min(item.stock,100000),description:String(item.description??'').slice(0,10000)};
}
async function requestProductData(url,fetcher) {
  let response;
  try{response=await fetcher(url,{signal:AbortSignal.timeout(30000)});}catch{throw new HttpError('DummyJSON is unavailable. Your saved catalog is unchanged. Please try again.',502);}
  if(response.status===404)throw new HttpError('That DummyJSON product ID does not exist.');
  if(!response.ok)throw new HttpError('DummyJSON is unavailable. Your saved catalog is unchanged. Please try again.',502);
  try{return await response.json();}catch{throw new HttpError('DummyJSON returned an invalid response.',502);}
}
export async function fetchCatalog(fetcher=fetch) {
  const payload=await requestProductData('https://dummyjson.com/products/category/groceries?limit=0',fetcher);
  if(!Array.isArray(payload?.products))throw new HttpError('The grocery API returned an invalid response.',502);
  const products=payload.products.filter(p=>p&&Object.hasOwn(CATEGORY_MAP,p.title)).map(normalizeProduct);
  if(!products.length)throw new HttpError('The grocery API returned no usable groceries.',502);
  return products;
}
export async function fetchProduct(identifier,fetcher=fetch) {
  let id=identifier;
  if(!/^\d+$/.test(id)){
    let url;try{url=new URL(id);}catch{throw new HttpError('Enter a numeric DummyJSON product ID or https://dummyjson.com/products/ID.');}
    if(url.protocol!=='https:'||url.hostname!=='dummyjson.com'||!/^\/products\/\d+\/?$/.test(url.pathname))throw new HttpError('Enter a numeric DummyJSON product ID or https://dummyjson.com/products/ID.');
    id=url.pathname.split('/').filter(Boolean).at(-1);
  }
  if(!/^\d{1,8}$/.test(id))throw new HttpError('Enter a valid numeric product ID.');
  const product=normalizeProduct(await requestProductData(`https://dummyjson.com/products/${id}`,fetcher));
  return {...product,source_price:product.price_cents/100,source_currency:'USD'};
}
export function syncCatalog(store,products) {
  return store.transaction(()=>{
    let created=0,updated=0;
    for(const p of products){
      if(store.get('SELECT id FROM products WHERE source_id=?',p.source_id)){
        store.run('UPDATE products SET name=?,category=?,unit=?,image=?,description=?,source_price_cents=?,source_currency=? WHERE source_id=?',p.name,p.category,p.unit,p.image,p.description,p.price_cents,'USD',p.source_id);updated++;
      }else{
        store.run('INSERT INTO products(name,category,unit,image,price_cents,old_price_cents,stock,description,source_id,source_price_cents,source_currency) VALUES(?,?,?,?,?,0,?,?,?,?,?)',p.name,p.category,p.unit,p.image,p.price_cents,p.stock,p.description,p.source_id,p.price_cents,'USD');created++;
      }
    }
    return {created,updated,provider:'DummyJSON',image_source:'API images'};
  });
}
