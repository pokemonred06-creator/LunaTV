/* global jest, test, expect, afterEach */
import { hydratePlayerSource, mergePlayerSourceDetails } from '@/lib/player-source-detail';
const originalFetch=global.fetch;
afterEach(()=>{global.fetch=originalFetch;jest.useRealTimers();});
const official=(count=1)=>({source:'hongguo',id:'7701935931787316286',title:'同一短劇第五季',year:'2026',poster:'',episodes:Array.from({length:count},(_,i)=>`/episode/${i}`),episodes_titles:[]});
const response=(data,status=200)=>({ok:status===200,status,json:async()=>data});
test('switching from a combined video back to official hydrates all102 episodes rather than search preview1',async()=>{
 const combined={...official(),source:'combined',id:'all-in-one'};
 global.fetch=jest.fn().mockResolvedValue(response(official(102)));
 expect(await hydratePlayerSource(combined)).toBe(combined);
 const restored=await hydratePlayerSource(official());
 expect(restored.episodes).toHaveLength(102);
 expect(global.fetch).toHaveBeenCalledTimes(1);
 expect(global.fetch.mock.calls[0][0]).toBe('/api/detail?source=hongguo&id=7701935931787316286');
 expect(global.fetch.mock.calls[0][1].cache).toBe('no-store');
});
test('background search summaries cannot overwrite or remove a known full detail',()=>{
 const full=official(102),combined={...official(),source:'combined',id:'all-in-one'};
 expect(mergePlayerSourceDetails([combined,official()],[full])).toEqual([combined,full]);
 expect(mergePlayerSourceDetails([combined],[full])).toEqual([combined,full]);
});
test.each([403,502])('detail failure %s does not silently retain a preview',async status=>{
 global.fetch=jest.fn().mockResolvedValue(response({},status));
 await expect(hydratePlayerSource(official())).rejects.toThrow();
});
test.each([{source:'elsewhere'},{id:'different'},{episodes:[]},{episodes:['']}])('mismatched or empty detail rejects %j',async extra=>{
 global.fetch=jest.fn().mockResolvedValue(response({...official(102),...extra}));
 await expect(hydratePlayerSource(official())).rejects.toThrow();
});
test('aborted source requests cannot return a result after response parsing',async()=>{
 const ac=new AbortController();
 global.fetch=jest.fn().mockResolvedValue({ok:true,json:async()=>{ac.abort();return official(102);}});
 await expect(hydratePlayerSource(official(),ac.signal)).rejects.toMatchObject({name:'AbortError'});
});
test('request deadline remains active through response-body consumption',async()=>{
 jest.useFakeTimers();
 global.fetch=jest.fn((_url,{signal})=>Promise.resolve({ok:true,json:()=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')),{once:true}))}));
 const pending=hydratePlayerSource(official());const rejected=expect(pending).rejects.toMatchObject({name:'AbortError'});
 await Promise.resolve();await jest.advanceTimersByTimeAsync(20001);await rejected;
});
