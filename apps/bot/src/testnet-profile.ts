export function verifyTestnetApi(network:unknown,invoiceConfig:unknown){
  const n=network as {name?:unknown;chainId?:unknown;currency?:unknown}|null;
  const c=invoiceConfig as {chainId?:unknown;contractAddress?:unknown;startBlock?:unknown;confirmations?:unknown;experimentalLocalCompatibility?:unknown}|null;
  if(!n||n.name!=='QIE Testnet'||n.chainId!==1983||n.currency!=='QIE'||!c||c.chainId!==1983||
    typeof c.contractAddress!=='string'||c.contractAddress.toLowerCase()!=='0x68347f43aaad7c11fd4fc1b4226c0a166162c1f4'||c.startBlock!==9943672||
    typeof c.confirmations!=='number'||c.confirmations<2||c.experimentalLocalCompatibility!==false)throw new Error('Verified Testnet API configuration required.');
}
