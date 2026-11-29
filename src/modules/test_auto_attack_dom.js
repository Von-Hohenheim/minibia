'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const data = [
 {id:'1',name:'Dragon',active:true,selected:false,health:900,maxHealth:1000,detail:'',type:null},
 {id:'2',name:'Dragon',active:true,selected:false,health:70,maxHealth:1000,detail:'',type:null},
 {id:'3',name:'Dragon',active:false,selected:false,health:null,maxHealth:null},
 {id:'4',name:'Other',active:true,selected:false,health:1,maxHealth:1000},
 {id:'5',name:'Dragon',active:true,selected:false,health:1,maxHealth:1000,detail:'LVL 99 [EK]'},
 {id:'6',name:'Dragon',active:true,selected:false,health:2,maxHealth:1000,detail:'',type:0}
];
let clickCount=0, confirm=true, clock=10000;
const rows=data.map(d=>({id:d.id,isConnected:true,style:{display:d.active?'flex':'none'},
 querySelector(s){if(s==='.battle-window-target-title')return {textContent:d.name};if(s.includes('.mana'))return {closest:()=>({style:{display:'none'}})};return null;},
 click(){clickCount++;if(confirm)d.selected=true;}
}));
const timers=new Map();let next=0;
const window={setTimeout(fn){timers.set(++next,fn);return next;},clearTimeout(id){timers.delete(id);}};
Object.defineProperty(window,'gameClient',{get(){throw Error('Protected getter accessed');}});
const document={querySelectorAll:()=>rows};
const FakeDate={now:()=>clock};
const bot={storage:{get:()=>({enabled:true}),set(){}},xray:{getActiveBattleTargets:()=>data.filter(d=>d.active)},addCleanup(){}};
vm.runInNewContext(fs.readFileSync(__dirname+'/auto-attack.js','utf8'),{window,document,Date:FakeDate});
window.__minibiaCopilotBundle.installAutoAttackModule(bot);
const a=bot.attack;
assert.equal(a.status().running,false,'do not resume automatically');
a.start();assert.equal(a.status().previewTarget,null,'empty allowlist');
a.addPriorityTarget('Dragon');assert.equal(a.status().previewTarget.id,'2');assert.equal(a.getNearbyMonsters().length,2);
assert.equal(clickCount,0,'preview makes no click');
a.start({executeDomClicks:true});a.tryAttack();assert.equal(clickCount,1);a.tryAttack();assert.equal(a.status().lastAttempt.confirmed,true);assert.equal(a.getCurrentTarget().id,'2');
a.tryAttack();assert.equal(clickCount,1,'do not toggle existing target');
data[1].selected=false;data[1].active=false;rows[1].style.display='none';clock+=2000;a.tryAttack();assert.equal(clickCount,2);a.tryAttack();assert.equal(a.getCurrentTarget().id,'1');
data[0].selected=false;confirm=false;clock+=2000;a.tryAttack();assert.equal(clickCount,3);clock+=3000;a.tryAttack();assert.equal(a.status().executionEnabled,false);a.tryAttack();assert.equal(clickCount,3,'no repeat after failed click');
a.stop();assert.equal(timers.size,0);assert.equal(a.status().running,false);assert.equal(a.canUseRune(),false);
console.log('PASS: allowlist, lowest HP, preview, manual arming, confirmed selection, preserve target, inactive excluded, failed click stops, cleanup');
