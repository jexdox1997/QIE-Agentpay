import {OperationBudget} from './security.js';
export class ReadinessProbe{
  private cache:{ok:boolean;expires:number}|undefined;
  private inFlight:Promise<boolean>|undefined;
  private readonly budget:OperationBudget;
  constructor(private readonly verify:()=>Promise<void>,timeoutMs=4000,private readonly cacheMs=5000,maxCalls=8){this.budget=new OperationBudget(timeoutMs,1,maxCalls);}
  async ready(){
    if(this.cache&&this.cache.expires>Date.now())return this.cache.ok;
    if(!this.inFlight)this.inFlight=this.budget.run(this.verify).then(()=>true,()=>false).then(ok=>{this.cache={ok,expires:Date.now()+this.cacheMs};return ok;}).finally(()=>{this.inFlight=undefined;});
    return this.inFlight;
  }
}
