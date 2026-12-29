import type {ReactNode} from 'react';
export type NoticeTone='error'|'warning'|'info'|'success';
export function InlineNotice({children,tone='error',className='',action}:{children:ReactNode;tone?:NoticeTone;className?:string;action?:ReactNode}){return <div className={`nookly-feedback nookly-feedback--${tone} ${className}`} role={tone==='error'||tone==='warning'?'alert':'status'}><div>{children}</div>{action&&<div className="nookly-feedback-action">{action}</div>}</div>;}
