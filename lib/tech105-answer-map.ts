/** JSONB may return keys in a different order; answer equality ignores order. */
export function sameAnswerMap(a:Record<string,string>,b:Record<string,string>){
 const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(key=>Object.prototype.hasOwnProperty.call(b,key)&&a[key]===b[key]);
}
