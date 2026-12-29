export function FieldError({message,id}:{message:string;id?:string}){return <p id={id} className="nookly-field-error" role="alert">{message}</p>;}
