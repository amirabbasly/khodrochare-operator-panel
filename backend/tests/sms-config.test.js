const test=require('node:test'),assert=require('node:assert/strict');
const {diagnoseSms}=require('../src/check-load-sms');
const valid={enabled:true,key:'sensitive-fixture-key',sender:'10009611',baseUrl:'https://www.payamak.vip/api/v2/RestWebApi'};
test('custom provider URL is supported and safe diagnostics never disclose the key',()=>{
 const result=diagnoseSms(valid);assert.equal(result.ready,true);assert.equal(result.endpointHost,'www.payamak.vip');assert.equal(result.errorCode,null);assert.ok(!JSON.stringify(result).includes(valid.key));
});
test('diagnostics distinguish missing, disabled and malformed settings',()=>{
 for(const [changes,reason] of [[{enabled:false},'SMS_DISABLED'],[{key:''},'SMS_KEY_MISSING'],[{key:'secret\\'},'SMS_KEY_INVALID'],[{sender:'wrong'},'SMS_SENDER_INVALID'],[{baseUrl:String.raw`https\://www\.payamak.vip/api/v2/RestWebApi`},'SMS_URL_INVALID']]){
  const result=diagnoseSms({...valid,...changes});assert.equal(result.ready,false);assert.equal(result.errorCode,reason);
 }
});
test('CRM environment values are trimmed and accepted without exposing credentials',()=>{
 const {execFileSync}=require('node:child_process');const raw=execFileSync(process.execPath,['src/check-load-sms.js'],{cwd:require('node:path').join(__dirname,'..'),env:{...process.env,NODE_ENV:'test',NIAZPARDAZ_API_KEY:' sensitive-fixture-key ',NIAZPARDAZ_SENDER:' 10009611 ',NIAZPARDAZ_BASE_URL:' https://www.payamak.vip/api/v2/RestWebApi ',LOAD_SMS_ENABLED:' TRUE '},encoding:'utf8'});
 assert.equal(JSON.parse(raw).ready,true);assert.ok(!raw.includes(valid.key));
});
