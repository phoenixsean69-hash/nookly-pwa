
import { useRef, useState } from 'react';
import {
  parsePropertyRules,
  serializePropertyRules
} from '../lib/propertyRules';

export function PropertyRulesEditor({
  value,
  onChange
}:{
  value:string;
  onChange:(value:string)=>void;
}){
  const [rows,setRows]=useState(()=>{
    const rules=parsePropertyRules(value);

    return (rules.length?rules:['']).map(
      (text,id)=>({id,text})
    );
  });

  const nextId=useRef(rows.length);

  function update(next:typeof rows){
    setRows(next);
    onChange(
      serializePropertyRules(next.map(row=>row.text))
    );
  }

  function add(){
    update([
      ...rows,
      {id:nextId.current++,text:''}
    ]);
  }

  return <section className="nw-wide nw-rules-editor">
    <h3>Property rules</h3>
    <p className="nw-small">
      Add any rules tenants should follow. This is optional.
    </p>

    <ol className="nw-rules-input-list">
      {rows.map((row,index)=>
        <li key={row.id}>
          <div className="nw-rule-input-row">
            <input
              type="text"
              aria-label={'Property rule '+(index+1)}
              placeholder="Enter a rule"
              value={row.text}
              onChange={event=>update(
                rows.map(item=>item.id===row.id
                  ?{...item,text:event.target.value}
                  :item)
              )}
              onKeyDown={event=>{
                if(event.key==='Enter'){
                  event.preventDefault();
                  if(row.text.trim())add();
                }
              }}
            />
            <button
              type="button"
              className="btn outline-btn"
              aria-label={'Remove rule '+(index+1)}
              onClick={()=>update(
                rows.filter(item=>item.id!==row.id)
              )}
            >
              Remove
            </button>
          </div>
        </li>
      )}
    </ol>

    <button
      type="button"
      className="btn outline-btn nw-add-rule"
      onClick={add}
    >
      + Add another rule
    </button>
  </section>;
}

export function PropertyRulesList({
  value
}:{value:unknown}){
  const rules=parsePropertyRules(value);

  if(!rules.length)return null;

  return <ul className="nw-property-rules-list">
    {rules.map((rule,index)=>
      <li key={index}>{rule}</li>
    )}
  </ul>;
}
