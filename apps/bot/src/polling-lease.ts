import {randomUUID} from 'node:crypto';
import type {ApiClient} from './api.js';
export class PollingLease{
  readonly owner=randomUUID();private expires=0;
  constructor(private readonly api:Pick<ApiClient,'pollingLease'>){}
  async acquire(){const result=await this.api.pollingLease('acquire',this.owner);if(!result.owned)throw Error('Polling lease refused.');this.expires=Date.now()+result.ttlMs-10000;}
  async renew(){if(Date.now()>=this.expires)throw Error('Polling lease expired.');const result=await this.api.pollingLease('renew',this.owner);if(!result.owned)throw Error('Polling lease lost.');this.expires=Date.now()+result.ttlMs-10000;}
  async release(){this.expires=0;await this.api.pollingLease('release',this.owner);}
}
