import {wordlists} from 'ethers';

// Conservative input gate, not a promise that arbitrary disguised secrets are detectable.
export function sensitive(text:string):boolean {
 if(/private[ _-]?key|seed[ _-]?phrase|mnemonic|secret[ _-]?key|recovery[ _-]?phrase|\bsk-[A-Za-z0-9_-]+|\bAIza[A-Za-z0-9_-]{20,}|\b\d{6,}:[A-Za-z0-9_-]{20,}/i.test(text))return true;
 const words=text.toLowerCase().match(/[a-z]+/g)??[];
 let run=0;for(const word of words){run=wordlists.en!.getWordIndex(word)>=0?run+1:0;if(run>=12)return true;}
 return /(?:^|[^a-f0-9])(?:0x)?[a-f0-9]{64}(?![a-f0-9])/i.test(text);
}
export function redactInvoiceIds(text:string){return text.replace(/0x[a-f0-9]{64}\b/gi,'[INVOICE_ID]');}
export const secretWarning='Sensitive-looking input was rejected and not sent to AI. Never send private keys, seed phrases or credentials. Clear the message in Telegram and rotate any exposed credentials.';
export const fallback='Use /help, /invoice, /invoice_status, /payment, /balance or /network. AI is unavailable or could not understand this request. No invoice was prepared.';
