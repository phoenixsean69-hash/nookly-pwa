export default function MoneyInput({value,onChange,min=0,disabled=false}:{value:string|number;onChange:(s:string)=>void;min?:number;disabled?:boolean}){
 const n=Number(value);const move=(delta:number)=>onChange(String(Math.min(100000,Math.max(min,Math.round(((Number.isFinite(n)?n:0)+delta)*100)/100))));
 return <span className="nlp-money"><button type="button" className="btn outline-btn" disabled={disabled} aria-label="Decrease by 5 dollars" onClick={()=>move(-5)}>−</button><input required type="number" min={min} max={100000} step="0.01" value={value} onChange={e=>onChange(e.target.value)} disabled={disabled}/><button type="button" className="btn outline-btn" disabled={disabled} aria-label="Increase by 5 dollars" onClick={()=>move(5)}>+</button></span>;
}
