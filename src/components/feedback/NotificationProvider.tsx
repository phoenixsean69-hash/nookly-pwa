import {useEffect,useRef,useState,type ReactNode} from 'react';
import {InlineNotice,type NoticeTone} from './InlineNotice';
type Feedback={id:number;text:string;tone:NoticeTone};
let sequence=0;
const listeners=new Set<(value:Feedback)=>void>();
export function notify(text:string,tone:NoticeTone='info'){const value={id:++sequence,text,tone};for(const listener of listeners)listener(value);}
export function NotificationProvider({children}:{children:ReactNode}){
 const [items,setItems]=useState<Feedback[]>([]);const timers=useRef(new Map<number,ReturnType<typeof setTimeout>>());
 useEffect(()=>{const add=(item:Feedback)=>{setItems(old=>[...old.filter(x=>x.text!==item.text),item].slice(-3));if(item.tone==='success'||item.tone==='info'){const timer=setTimeout(()=>{setItems(old=>old.filter(x=>x.id!==item.id));timers.current.delete(item.id);},6000);timers.current.set(item.id,timer);}};listeners.add(add);return()=>{listeners.delete(add);for(const timer of timers.current.values())clearTimeout(timer);timers.current.clear();};},[]);
 return <>{children}{items.length>0&&<aside className="nookly-feedback-stack" aria-label="Nookly notifications">{items.map(item=><InlineNotice key={item.id} tone={item.tone} action={<button type="button" className="nookly-feedback-dismiss" aria-label="Dismiss notification" onClick={()=>setItems(old=>old.filter(x=>x.id!==item.id))}>Dismiss</button>}>{item.text}</InlineNotice>)}</aside>}</>;
}
