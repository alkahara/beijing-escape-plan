const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const state=new Map(),context={URL,URLSearchParams,window:{},sessionStorage:{getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v),removeItem:k=>state.delete(k)}};
vm.createContext(context);vm.runInContext(fs.readFileSync('app/src/main/assets/legacy/dev/journey/invite-link.js','utf8'),context);
const helper=context.window.ZhuyeInvite,code='abcdefghijklmnop';
const link=helper.format(code,'https://shared.example/');
assert.equal(helper.parse(link).invite,code);assert.equal(helper.parse(link).service,'https://shared.example');
for(const input of ['https://bad.example/?invite='+code,'zhuye://join?invite='+code+'&service=http%3A%2F%2Fhost',link+'&invite=anothercode12345',link+'#x',link.replace('https%3A%2F%2Fshared.example','https%3A%2F%2Fu%3Ap%40host')])assert.throws(()=>helper.parse(input));
helper.remember(helper.parse(link));assert.equal(helper.pending().invite,code);helper.clear();assert.equal(helper.pending(),null);
console.log('PASS: scoped invitation format, HTTPS service, duplicate rejection, credential rejection, local pending invitation');
