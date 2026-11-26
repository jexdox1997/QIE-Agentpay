import assert from 'node:assert/strict';
import {test} from 'node:test';
import {verifyTestnetApi} from '../src/testnet-profile.js';
const network={name:'QIE Testnet',chainId:1983,currency:'QIE'};
const config={chainId:1983,contractAddress:'0x68347F43AAAD7C11fd4fc1b4226c0a166162C1f4',startBlock:9943672,confirmations:2,experimentalLocalCompatibility:false};
test('Testnet bot accepts the verified API binding',()=>assert.doesNotThrow(()=>verifyTestnetApi(network,config)));
for(const [key,value]of Object.entries({chainId:31337,contractAddress:'0x'+'11'.repeat(20),startBlock:0,confirmations:1,experimentalLocalCompatibility:true}))test(`Testnet bot rejects mismatched ${key}`,()=>assert.throws(()=>verifyTestnetApi(network,{...config,[key]:value})));
test('Testnet bot rejects wrong network and currency before polling',()=>{
 assert.throws(()=>verifyTestnetApi({...network,chainId:31337},config));assert.throws(()=>verifyTestnetApi({...network,currency:'ETH'},config));assert.throws(()=>verifyTestnetApi(null,config));
});
