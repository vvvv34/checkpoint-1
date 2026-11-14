export class HttpError extends Error {
  constructor(message, status=400) {super(message);this.status=status;}
}
export function text(data, key, limit=200) {
  const value=data[key];
  if(typeof value!=='string'||!value.trim()||value.trim().length>limit)throw new HttpError(`Please enter a valid ${key.replaceAll('_',' ')} (up to ${limit} characters).`);
  return value.trim();
}
export function integer(value,label,min=0,max=100000) {
  if(!Number.isInteger(value)||value<min||value>max)throw new HttpError(`${label} must be a whole number between ${min} and ${max}.`);
  return value;
}
export function cents(value,label='Price') {
  if(!['string','number'].includes(typeof value)||!/^\d+(\.\d{1,2})?$/.test(String(value)))throw new HttpError(`${label} must be an amount with at most two decimal places.`);
  const amount=Number(value);
  if(!Number.isFinite(amount)||amount<0||amount>100000)throw new HttpError(`${label} is out of range.`);
  return Math.round(amount*100);
}
export function productValues(data,categories) {
  const name=text(data,'name',180),category=text(data,'category',40),unit=text(data,'unit',50),image=text(data,'image',2000);
  if(!categories.includes(category))throw new HttpError('Choose a valid category.');
  let validImage=image.startsWith('/static/images/')&&!image.includes('..');
  try{const url=new URL(image);validImage ||= url.protocol==='https:'&&Boolean(url.hostname);}catch{}
  if(!validImage)throw new HttpError('Use an HTTPS image URL.');
  const price=cents(data.price);if(!price)throw new HttpError('Price must be greater than zero.');
  const old=cents(data.old_price||0,'Original price'),stock=integer(data.stock,'Stock');
  const description=data.description??'';
  if(typeof description!=='string'||description.length>10000)throw new HttpError('Description must be text up to 10000 characters.');
  const sourceId=String(data.source_id??'').slice(0,30),sourcePrice=data.source_price==null?null:cents(data.source_price,'Source price');
  return [name,category,unit,image,price,old,stock,description.trim(),sourceId,sourcePrice,String(data.source_currency??'').slice(0,10)];
}
