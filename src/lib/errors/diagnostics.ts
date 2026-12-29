import type {ErrorCode,ErrorContext} from './codes';
// No raw exception text, stack, account IDs, request bodies or credentials.
export function reportError(context:ErrorContext,code:ErrorCode){console.warn('[NOOKLY ERROR]',{context,code});}
