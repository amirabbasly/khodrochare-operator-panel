'use strict';
// Print configuration flags only. Never print the API key or provider responses.
function diagnoseSms(settings){
 let endpointValid=false,endpointHost=null;
 try{const raw=String(settings.baseUrl||''),url=new URL(raw);endpointHost=url.hostname;endpointValid=url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&!raw.includes('\\');}catch{}
 const apiKeyPresent=Boolean(settings.key?.trim()),apiKeyFormatValid=apiKeyPresent&&!/[\s\\]/.test(settings.key),senderValid=/^\d{4,20}$/.test(settings.sender||'');
 const errorCode=!settings.enabled?'SMS_DISABLED':!apiKeyPresent?'SMS_KEY_MISSING':!apiKeyFormatValid?'SMS_KEY_INVALID':!senderValid?'SMS_SENDER_INVALID':!endpointValid?'SMS_URL_INVALID':null;
 return {enabled:!!settings.enabled,apiKeyPresent,apiKeyFormatValid,senderValid,endpointValid,endpointHost,ready:!errorCode,errorCode};
}
if(require.main===module)console.log(JSON.stringify(diagnoseSms(require('./config').loadSms),null,2));
module.exports={diagnoseSms};
