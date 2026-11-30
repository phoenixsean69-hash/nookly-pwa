import { inventoryPlan, validateInventoryPlan, type RoomCategoryInput } from '../lib/roomInventoryClient';
import '../room-inventory.css';
export function initialRoomCategory():RoomCategoryInput{return {name:'',capacity:1,roomCount:1,monthlyRentCents:0,depositCents:0,currency:'USD',genderPolicy:'mixed'};}
export default function NewPropertyRooms({categories,onChange,confirmed,onConfirm}:{categories:RoomCategoryInput[];onChange:(v:RoomCategoryInput[])=>void;confirmed:boolean;onConfirm:(v:boolean)=>void}){
 const plan=inventoryPlan(categories),error=validateInventoryPlan(categories);
 const update=(i:number,patch:Partial<RoomCategoryInput>)=>onChange(categories.map((x,n)=>n===i?{...x,...patch}:x));
 const value=(n:number)=>Number.isFinite(n)?n:'';
 return <section className="nri-create"><h3>Room categories</h3><p className="nw-small">Set the number of physical rooms, capacity and rent per person for each category. All beds start vacant; the listing stays paused.</p>
 {categories.map((r,i)=><fieldset key={i} className="nri-create-category"><legend>Category {i+1}</legend><label>Category name<input required maxLength={100} placeholder="e.g. Double room" value={r.name} onChange={e=>update(i,{name:e.target.value})}/></label><div className="nri-fields">
 <label>Number of rooms<input required type="number" min={1} max={80} step={1} value={value(r.roomCount)} onChange={e=>update(i,{roomCount:e.target.valueAsNumber})}/></label>
 <label>People per room<input required type="number" min={1} max={16} step={1} value={value(r.capacity)} onChange={e=>update(i,{capacity:e.target.valueAsNumber})}/></label>
 <label>Rent per person (USD/month)<input required type="number" min="0.01" max={100000} step="0.01" value={value(r.monthlyRentCents/100)} onChange={e=>update(i,{monthlyRentCents:Math.round(e.target.valueAsNumber*100)})}/></label>
 <label>Deposit per person (USD)<input required type="number" min={0} max={100000} step="0.01" value={value(r.depositCents/100)} onChange={e=>update(i,{depositCents:Math.round(e.target.valueAsNumber*100)})}/></label>
 </div><label>Room policy<select value={r.genderPolicy} onChange={e=>update(i,{genderPolicy:e.target.value as RoomCategoryInput['genderPolicy']})}><option value="mixed">Mixed</option><option value="female">Female only</option><option value="male">Male only</option></select></label>
 {categories.length>1&&<button type="button" className="btn outline-btn" onClick={()=>onChange(categories.filter((_,n)=>n!==i))}>Remove category</button>}</fieldset>)}
 <button type="button" className="btn outline-btn" disabled={categories.length>=20} onClick={()=>onChange([...categories,initialRoomCategory()])}>+ Add room category</button>
 <div className="nri-metrics"><div><small>Rooms</small><strong>{value(plan.rooms)}</strong></div><div><small>Total beds</small><strong>{value(plan.beds)}</strong></div><div><small>Vacant on setup</small><strong>{value(plan.beds)}</strong></div></div>
 <p className="nw-small">{value(plan.operations)} / 80 inventory rows · {error||'Ready to initialize'}</p>
 <label className="nw-checkbox"><input type="checkbox" checked={confirmed} onChange={e=>onConfirm(e.target.checked)}/> I confirm this property has no existing tenants, reservations or applications to reconcile.</label></section>;
}
