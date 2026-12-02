type Json = null | string | number | boolean | Json[] | { [key:string]:Json };
function items(source:string, side:string):Json[] {
  let value:Json;
  try {value=JSON.parse(source);} catch(error){throw new Error(`Invalid ${side} JSON: ${error instanceof Error ? error.message : String(error)}`);}
  if(Array.isArray(value))return value;
  if(value && typeof value==='object' && Array.isArray(value.input))return value.input;
  throw new Error(`Invalid ${side} payload: expected an input array or an object with an input array.`);
}
type Diff={ path:string; left_value:Json; right_value:Json };
function compare(a:Json|undefined,b:Json|undefined,path:string):Diff|null {
  if(a===b)return null;
  if(a!==null && b!==null && typeof a==='object' && typeof b==='object' && Array.isArray(a)===Array.isArray(b)) {
    if(Array.isArray(a) && Array.isArray(b)) {
      for(let i=0;i<Math.max(a.length,b.length);i++){const diff=compare(a[i],b[i],`${path}[${i}]`);if(diff)return diff;}
      return null;
    }
    if(!Array.isArray(a) && !Array.isArray(b)) {
      for(const k of new Set([...Object.keys(a),...Object.keys(b)])) {
        const diff=compare(Object.hasOwn(a,k)?a[k]:undefined,Object.hasOwn(b,k)?b[k]:undefined,`${path}.${k}`);if(diff)return diff;
      }
      return null;
    }
  }
  return {path,left_value:a??null,right_value:b??null};
}
const summary=(index:number,item:Json|undefined)=>`${String(index).padStart(2,'0')} ${item===undefined?'<missing>':JSON.stringify(item).slice(0,160)}`;
/** The pasted requests stay in the editor; comparing does not invoke a provider or require a backend. */
export function compareInputs(left:string,right:string){
  const a=items(left,'left'),b=items(right,'right');let index=0;let difference=null;
  for(;index<Math.max(a.length,b.length);index++){
    const d=compare(a[index],b[index],`input[${index}]`);if(d){difference={item_index:index,...d,left_summary:summary(index,a[index]),right_summary:summary(index,b[index])};break;}
  }
  const result={common_prefix_items:index,left_item_count:a.length,right_item_count:b.length,difference};
  const lines=['OpenAI input comparison',`common_prefix_items=${index}`,`left_item_count=${a.length}`,`right_item_count=${b.length}`];
  if(difference)lines.push(`first_different_item_index=${index}`,`first_different_path=${difference.path}`,`left_summary=${difference.left_summary}`,`right_summary=${difference.right_summary}`,`left_value=${JSON.stringify(difference.left_value,null,2)}`,`right_value=${JSON.stringify(difference.right_value,null,2)}`);else lines.push('difference=none');
  return {...result,formatted:lines.join('\n')};
}
