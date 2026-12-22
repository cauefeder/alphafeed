import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadHourly } from '../src/hourly.mjs';

const H=3600000, end=500000*H;
const sample=()=>({ schema:'btc-hourly-v1',provider:'Binance',symbol:'BTCUSDT',instrument:'spot',
  interval:'1h',through:end,observedAt:end+500, bars:Array.from({length:721},(_,i)=>[end+(i-721)*H,10,12,9,11,0]) });

test('one cloud read gives the last seven complete days to the chart',async()=>{
  let calls=0;
  const result=await loadHourly(async()=>{calls++;return sample();},()=>assert.fail(),()=>end+1000);
  assert.equal(calls,1);
  assert.equal(result.data.length,168);
  assert.equal(result.data[0].openTime,end-168*H);
  assert.equal(result.data.at(-1).closeTime,end-1);
  assert.equal(result.data.at(-1).hour,new Date(end-H).getUTCHours());
  assert.equal(result.asOf,new Date(end-1).toISOString());
  assert.match(result.source,/AlphaFeed/);
});

test('degraded service or an invalid history triggers the existing loader once',async()=>{
  const bad=sample(); bad.bars[1][0]+=1;
  const nan=sample(); nan.bars[10][2]=NaN;
  for(const item of [null,{},bad,nan,{...sample(),through:end-H},{...sample(),observedAt:end+1100},
      {...sample(),interval:'4h'},{...sample(),provider:'Binance.US'},new Error('offline')]){
    let falls=0;
    const result=await loadHourly(async()=>{if(item instanceof Error)throw item;return item;},
      ()=>{falls++;return 'direct';},()=>end+1000);
    assert.equal(result,'direct');
    assert.equal(falls,1);
  }
});
