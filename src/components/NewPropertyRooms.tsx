// nookly-listing-parity-v1
import MoneyInput from './MoneyInput';
import { inventoryPlan, validateInventoryPlan, type RoomCategoryInput } from '../lib/roomInventoryClient';
import '../room-inventory.css';
export function initialRoomCategory():RoomCategoryInput{return {name:'',capacity:1,roomCount:1,hasEnsuite:false,monthlyRentCents:0,depositCents:0,currency:'USD',genderPolicy:'mixed'};}
export default function NewPropertyRooms({categories,onChange,confirmed,onConfirm,phase='all'}:{categories:RoomCategoryInput[];onChange:(v:RoomCategoryInput[])=>void;confirmed:boolean;onConfirm:(v:boolean)=>void;phase?:'all'|'layout'|'pricing'}){
 const plan=inventoryPlan(categories),error=validateInventoryPlan(phase==='layout'?categories.map(c=>({...c,monthlyRentCents:1,depositCents:0})):categories);
 const update=(i:number,patch:Partial<RoomCategoryInput>)=>onChange(categories.map((x,n)=>n===i?{...x,...patch}:x));
 const value=(n:number)=>Number.isFinite(n)?n:'';
 return <section className="nri-create"><h3>{phase==='pricing'?'Room pricing':'Room categories'}</h3><p className="nw-small">{phase==='pricing'?'Set the monthly rent and deposit per person for each category.':'Set the number of rooms and capacity for each category. All beds start vacant.'}</p>
 {categories.map((r,i)=><fieldset key={i} className="nri-create-category"><legend>{phase==='pricing'?(r.name||'Category '+(i+1)):('Category '+(i+1))}</legend>{phase!=='pricing'&&<label>Category name<input required maxLength={100} placeholder="e.g. Double room" value={r.name} onChange={e=>update(i,{name:e.target.value})}/></label>}<div className="nri-fields">{phase!=='pricing'&&<>
 <label>Number of rooms<input required type="number" min={1} max={80} step={1} value={value(r.roomCount)} onChange={e=>update(i,{roomCount:e.target.valueAsNumber})}/></label>
 <label>People per room<input required type="number" min={1} max={16} step={1} value={value(r.capacity)} onChange={e=>update(i,{capacity:e.target.valueAsNumber})}/></label>
 </>}{phase!=='layout'&&<><label>Rent per person (USD/month)<MoneyInput min={0.01} value={value(r.monthlyRentCents/100)} onChange={v=>update(i,{monthlyRentCents:v.trim()?Math.round(Number(v)*100):NaN})}/></label>
 <label>Deposit per person (USD)<MoneyInput value={value(r.depositCents/100)} onChange={v=>update(i,{depositCents:v.trim()?Math.round(Number(v)*100):NaN})}/></label>
 </>}</div>{phase!=='pricing'&&<><label className="nw-checkbox"><input type="checkbox" checked={r.hasEnsuite===true} onChange={e=>update(i,{hasEnsuite:e.target.checked})}/> Has en-suite bathroom?</label><label>Room policy<select value={r.genderPolicy} onChange={e=>update(i,{genderPolicy:e.target.value as RoomCategoryInput['genderPolicy']})}><option value="mixed">Mixed</option><option value="female">Female only</option><option value="male">Male only</option></select></label>
 {categories.length>1&&<button type="button" className="btn outline-btn" onClick={()=>onChange(categories.filter((_,n)=>n!==i))}>Remove category</button>}</>}</fieldset>)}
 {phase!=='pricing'&&<><button type="button" className="btn outline-btn" disabled={categories.length>=20} onClick={()=>onChange([...categories,initialRoomCategory()])}>+ Add room category</button>
 <div className="nri-metrics"><div><small>Rooms</small><strong>{value(plan.rooms)}</strong></div><div><small>Total beds</small><strong>{value(plan.beds)}</strong></div><div><small>Vacant on setup</small><strong>{value(plan.beds)}</strong></div></div>
 {error&&<p className="nw-small" role="status">{error}</p>}</>}
 {phase==='all'&&<label className="nw-checkbox"><input type="checkbox" checked={confirmed} onChange={e=>onConfirm(e.target.checked)}/> I confirm this property has no existing tenants, reservations or applications to reconcile.</label>}</section>;
}
