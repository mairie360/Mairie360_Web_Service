const assert=require('node:assert/strict');
const {test,before,after,beforeEach,afterEach}=require('node:test');
const {requireTs}=require('./support/typescript.cjs');
const {createFrontHarness}=require('./support/front-harness.cjs');
const {loginCurrentAgentSource,selectableCurrentAgent}=requireTs('src/modules/projects/lib/current-agent.ts');
const h=createFrontHarness();
before(()=>h.start());after(()=>h.stop());
beforeEach(()=>{h.reset();h.signIn('received-access');});
// The harness records any call to Login other than its renewal and sign-out as a violation.
afterEach(()=>assert.deepEqual(h.violations(),[]));
test('MAIR-1235 the caller id goes through the front route to GET /me of the single BFF, never through Login',async()=>{
 h.bffProject.on('get','/me',{body:{user:{id:12,first_name:'Agent',last_name:'Municipal',email:'agent@example.test',status:'ACTIVE'},groups:[],roles:[]}});
 const agent=await loginCurrentAgentSource.read(new AbortController().signal);
 assert.deepEqual(agent,{id:'12',namespace:'user'});
 assert.equal(selectableCurrentAgent(agent,[{value:'user-12',label:'Agent reçu'}]),'user-12');
 assert.deepEqual(h.browserCalls.map(call=>call.path),['/api/auth/current-user']);
 const reads=h.bffProject.calls('/me','get');
 assert.equal(reads.length,1);
 assert.equal(reads[0].headers.authorization,'Bearer received-access');
 assert.equal(h.bffUser.requests.length,0,'the former User session BFF is never reached');
 assert.deepEqual(h.ownerCalls,[]);
});
test('the same real chain preserves manual assignment when the optional id is absent',async()=>{
 assert.equal(await loginCurrentAgentSource.read(new AbortController().signal),null);
 assert.equal(h.bffProject.calls('/me','get').length,1);
 assert.deepEqual(h.ownerCalls,[]);
});
