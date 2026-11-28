import {randomUUID} from 'node:crypto';
import type {ApiClient} from './api.js';
import {PollingLeaseBusyError} from './api.js';
import {setTimeout as delay} from 'node:timers/promises';
export class PollingLease{
  readonly owner=randomUUID();private expires=0;
  constructor(private readonly api:Pick<ApiClient,'pollingLease'>){}
  async acquire(signal?:AbortSignal){signal?.throwIfAborted();const result=await this.api.pollingLease('acquire',this.owner,signal);if(!result.owned)throw new PollingLeaseBusyError('Polling lease refused.');this.expires=Date.now()+result.ttlMs-10000;if(signal?.aborted){await this.release().catch(()=>{});signal.throwIfAborted();}}
  async acquireWhenAvailable(options:{signal?:AbortSignal;timeoutMs?:number;intervalMs?:number}={}){
    const timeoutMs=options.timeoutMs??130000,intervalMs=options.intervalMs??5000;
    if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>130000||!Number.isInteger(intervalMs)||intervalMs<1||intervalMs>5000)throw Error('Invalid lease wait budget.');
    const signal=AbortSignal.any([AbortSignal.timeout(timeoutMs),...(options.signal?[options.signal]:[])]);
    // At most 27 attempts, even when a test clock or transport behaves unexpectedly.
    for(let attempt=0;attempt<27;attempt++){
      signal.throwIfAborted();
      try{await this.acquire(signal);return;}catch(error){if(signal.aborted)signal.throwIfAborted();if(!(error instanceof PollingLeaseBusyError))throw error;}
      if(attempt===26)break;
      await delay(intervalMs,undefined,{signal});
    }
    throw new PollingLeaseBusyError('Polling lease wait budget exhausted.');
  }
  async renew(){if(Date.now()>=this.expires)throw Error('Polling lease expired.');const result=await this.api.pollingLease('renew',this.owner);if(!result.owned)throw Error('Polling lease lost.');this.expires=Date.now()+result.ttlMs-10000;}
  async release(){this.expires=0;await this.api.pollingLease('release',this.owner);}
}
