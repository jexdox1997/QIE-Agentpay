export type LimitReason='USER_MINUTE'|'USER_DAY'|'GLOBAL_DAY'|'CAPACITY'|'USER_CAPACITY'|'PROVIDER_MINUTE'|'PROVIDER_DAY'|'PROVIDER_TOKENS'|'PROVIDER_COOLDOWN';
export type Admission={allowed:true}|{allowed:false;reason:LimitReason;retryAfter:number};
export type DiagnosticCode='OK'|'INPUT_REJECTED'|'CAPACITY'|'TRANSPORT'|'TIMEOUT'|'HTTP_ERROR'|'TRUNCATED'|'REFUSAL'|'TOOLS_REJECTED'|'ENVELOPE_INVALID'|'JSON_INVALID'|'SCHEMA_INVALID'|'SENSITIVE_OUTPUT'|'RESPONSE_TOO_LARGE'|'USAGE_LIMIT'|'LEDGER_UNAVAILABLE'|'UNKNOWN_INTENT'|'BACKEND_ERROR';
export type Diagnostic={requestId:string;stage:'input'|'admission'|'request'|'response'|'decode'|'validate'|'route'|'backend'|'done';code:DiagnosticCode;elapsedMs:number;httpStatus?:number;finishReason?:'stop'|'length'|'tool_calls'|'content_filter'|'other';inputTokens?:number;outputTokens?:number;reasoningTokens?:number;reason?:LimitReason;wireAttempted?:boolean;responseReceived?:boolean};
export type DiagnosticSink=(event:Readonly<Diagnostic>)=>void;
const stages=new Set(['input','admission','request','response','decode','validate','route','backend','done']);
const codes=new Set(['OK','INPUT_REJECTED','CAPACITY','TRANSPORT','TIMEOUT','HTTP_ERROR','TRUNCATED','REFUSAL','TOOLS_REJECTED','ENVELOPE_INVALID','JSON_INVALID','SCHEMA_INVALID','SENSITIVE_OUTPUT','RESPONSE_TOO_LARGE','USAGE_LIMIT','LEDGER_UNAVAILABLE','UNKNOWN_INTENT','BACKEND_ERROR']);
const reasons=new Set(['USER_MINUTE','USER_DAY','GLOBAL_DAY','CAPACITY','USER_CAPACITY','PROVIDER_MINUTE','PROVIDER_DAY','PROVIDER_TOKENS','PROVIDER_COOLDOWN']);
const finishes=new Set(['stop','length','tool_calls','content_filter','other']);
// Rebuild a fixed whitelist rather than serializing errors, bodies or unknown fields.
export function emitDiagnostic(sink:DiagnosticSink,event:Diagnostic){
 const safe:Record<string,unknown>={event:'ai_request',requestId:typeof event.requestId==='string'&&/^[a-f0-9-]{36}$/.test(event.requestId)?event.requestId:'invalid',stage:stages.has(event.stage)?event.stage:'input',code:codes.has(event.code)?event.code:'SCHEMA_INVALID',elapsedMs:Number.isFinite(event.elapsedMs)?Math.max(0,Math.min(86400000,Math.floor(event.elapsedMs))):0};
 for(const field of ['httpStatus','inputTokens','outputTokens','reasoningTokens']as const){const value=event[field];if(typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=1000000000)safe[field]=value;}
 for(const field of ['wireAttempted','responseReceived']as const)if(typeof event[field]==='boolean')safe[field]=event[field];
 if(event.finishReason)safe.finishReason=finishes.has(event.finishReason)?event.finishReason:'other';if(event.reason&&reasons.has(event.reason))safe.reason=event.reason;
 try{sink(Object.freeze(safe) as unknown as Diagnostic);}catch{/* Telemetry failures must not trigger retries or reveal raw data. */}
}
export const consoleDiagnostics:DiagnosticSink=event=>console.info(JSON.stringify(event));
export function limitMessage(reason:LimitReason,retryAfter:number){
 const names:Record<LimitReason,string>={USER_MINUTE:'your 60-second request limit',USER_DAY:'your daily request limit',GLOBAL_DAY:'the application daily admission limit',CAPACITY:'the concurrent request limit',USER_CAPACITY:'the assistant identity capacity',PROVIDER_MINUTE:'the local global 60-second provider limit',PROVIDER_DAY:'the global rolling 24-hour provider allowance',PROVIDER_TOKENS:'the local provider token allowance',PROVIDER_COOLDOWN:'the pause after a Google quota rejection'};
 return `AI usage limit reached: ${names[reason]}. Try again in ${Math.max(1,Math.ceil(retryAfter))} seconds. Use /help, /network or other deterministic commands.`;
}
