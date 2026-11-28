const reasons=new Set(['invalid_origin','maintenance','not_found','not_ready','starting','upstream_unavailable','HTTPS_REQUIRED','INVALID_ORIGIN','NOT_READY','RATE_LIMITED','SERVICE_BUSY','INTERNAL_ERROR','RPC_UNAVAILABLE','RPC_DISAGREEMENT','OPERATION_TIMEOUT','CONTRACT_MISMATCH','TRANSACTION_ESTIMATE_FAILED','UNVERIFIED_EVENT','CONTAINER_COMMAND_FAILED','ASSERTION_FAILED','UNAVAILABLE']);
export function sanitizeFailure(value,scenario='unknown'){
 const safeWord=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v)?v:'unknown';
 return{scenario:safeWord(value?.scenario??scenario),path:typeof value?.path==='string'&&/^\/[a-zA-Z0-9/._%-]{0,511}$/.test(value.path)?value.path:'unavailable',expectedStatus:Number.isInteger(value?.expectedStatus)?value.expectedStatus:'unavailable',actualStatus:Number.isInteger(value?.actualStatus)?value.actualStatus:'unavailable',reason:reasons.has(value?.reason)?value.reason:'UNAVAILABLE'};
}
export function expectStatus(reply,expectedStatus,scenario){
 if(reply.status===expectedStatus)return reply;
 const detail=sanitizeFailure({scenario,path:reply.path,expectedStatus,actualStatus:reply.status,reason:reply.body?.status??reply.body?.error?.code});
 console.error('CI_FAILURE '+JSON.stringify(detail));const error=new Error('CI HTTP status assertion failed.');error.detail=detail;throw error;
}
export function commandFailure(error,scenario){
 const match=String(error?.stderr??'').match(/CI_FAILURE (\{[^\r\n]*\})/);
 if(match){try{return sanitizeFailure(JSON.parse(match[1]),scenario);}catch{}}
 return sanitizeFailure({scenario,reason:'CONTAINER_COMMAND_FAILED'});
}
