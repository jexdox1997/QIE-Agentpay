import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ApiClient} from '../src/api.js';
import {cloudBotEnvironment,verifyCloudApi} from '../src/cloud-profile.js';
import {PollingLease} from '../src/polling-lease.js';
const env={TELEGRAM_BOT_TOKEN:'123:fixture',BOT_API_TOKEN:'f'.repeat(32),API_BASE_URL:'https://api.example.com',PUBLIC_WEB_ORIGIN:'https://pay.example.com',CLOUD_POLLING_ENABLED:'true'};
test('cloud bot requires explicit polling handover, separate HTTPS public origin and Testnet identity',()=>{
 const c=cloudBotEnvironment(env);assert.equal(c.EXPECTED_CHAIN_ID,'1983');assert.equal(c.PUBLIC_WEB_ORIGIN,env.PUBLIC_WEB_ORIGIN);assert.equal(c.API_BASE_URL,env.API_BASE_URL);
 for(const values of [{CLOUD_POLLING_ENABLED:'false'},{PUBLIC_WEB_ORIGIN:'http://pay.example.com'},{EXPECTED_CHAIN_ID:'31337'},{API_BASE_URL:'http://localhost:3000'},{PRIVATE_KEY:'fixture'},{EXPERIMENTAL_COMPATIBILITY:'true'},{PUBLIC_WEB_ORIGIN:'https://10.0.0.1'}])assert.throws(()=>cloudBotEnvironment({...env,...values}));
});
test('private Render API HTTP requires explicit opt-in and never determines public signing links',()=>{
 assert.throws(()=>cloudBotEnvironment({...env,API_BASE_URL:'http://agentpay-api:10000'}));
 const c=cloudBotEnvironment({...env,API_BASE_URL:'http://agentpay-api:10000',CLOUD_PRIVATE_API_HTTP:'true'});
 const id='0x'+'ab'.repeat(32);const api=new ApiClient(c.API_BASE_URL!,25000,fetch,env.BOT_API_TOKEN,1983,c.PUBLIC_WEB_ORIGIN);
 assert.equal(api.signingLink(id),'https://pay.example.com/wallet/#'+id);assert.ok(!api.signingLink(id).includes(env.BOT_API_TOKEN));
 assert.throws(()=>cloudBotEnvironment({...env,API_BASE_URL:'http://external.example.com',CLOUD_PRIVATE_API_HTTP:'true'}));
});
test('legacy bot signing links retain the local API base when no public origin is configured',()=>{
 const api=new ApiClient('http://127.0.0.1:3000');assert.equal(api.signingLink('0x'+'ab'.repeat(32)),'http://127.0.0.1:3000/wallet/#0x'+'ab'.repeat(32));assert.throws(()=>api.signingLink('../anything'));
});
function replies(config:Record<string,unknown>={}){return (async(url,init)=>{assert.equal(new Headers(init?.headers).get('authorization'),'Bearer '+env.BOT_API_TOKEN);assert.equal(init?.redirect,'error');const path=new URL(String(url)).pathname;
 return Response.json(path==='/api/network'?{name:'QIE Testnet',chainId:1983,currency:'QIE'}:path==='/ready'?{status:'ready'}:{chainId:1983,contractAddress:'0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4',startBlock:9943672,confirmations:2,experimentalLocalCompatibility:false,publicWebOrigin:env.PUBLIC_WEB_ORIGIN,...config});}) as typeof fetch;}
test('cloud bot verifies API deployment, readiness and matching public origin before launch',async()=>{
 const c=cloudBotEnvironment(env);await verifyCloudApi(c,replies());
 for(const mismatch of [{chainId:1990},{publicWebOrigin:'https://wrong.example.com'},{experimentalLocalCompatibility:true}])await assert.rejects(()=>verifyCloudApi(c,replies(mismatch)));
});
test('polling lease refuses denied acquire, expired ownership and renewal rejection',async()=>{
 const refused=new PollingLease({pollingLease:async()=>({owned:false,ttlMs:120000})});await assert.rejects(()=>refused.acquire());
 const calls:string[]=[];let granted=true;const lease=new PollingLease({pollingLease:async action=>{calls.push(action);return{owned:granted,ttlMs:120000};}});
 await assert.rejects(()=>lease.renew());await lease.acquire();await lease.renew();granted=false;await assert.rejects(()=>lease.renew());await lease.release();await assert.rejects(()=>lease.renew());assert.deepEqual(calls,['acquire','renew','renew','release']);
});
test('separate cloud worker owners have independent random lease identities',()=>{
 const api={pollingLease:async()=>({owned:true,ttlMs:120000 as const})};assert.notEqual(new PollingLease(api).owner,new PollingLease(api).owner);
});
