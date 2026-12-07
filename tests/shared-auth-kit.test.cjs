const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadRootLayout } = require('./support/root-layout.cjs');
const loader = require('./support/load-ts.cjs');
const load = file => loader.requireSrc ? loader.requireSrc(file) : loader.loadTs ? loader.loadTs(file) : loader.requireTs ? loader.requireTs('src/'+file) : require('../src/'+file);
const React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');
const root=path.resolve(__dirname,'..');
const { forgedSessionJwt, signedSessionJwt } = require('./support/session-key.cjs');

// One cookie bag for the whole file: the root layout module is loaded once and keeps the `next/headers` stand-in it saw.
const bag={};
const {Layout,Shell}=loadRootLayout(()=>({Layout:load('app/layout.tsx').default,Shell:require('@mairie360/lib-components/shell').AccessibleShell}),bag);

test('server cookies determine Admin navigation before any role network request',async()=>{
  for(const [role,expected] of [['Admin',true],['Responsable',false],['User',false],[undefined,false]]) {
    bag.accessToken=signedSessionJwt(role?{role}:{});
    const tree=await Layout({children:React.createElement(Shell,{isAdmin:!expected,hrefs:{admin:'/admin'}},'Page content')});
    const html=renderToStaticMarkup(tree);
    assert.equal(/<button[^>]*data-admin="true"/.test(html),expected, String(role));
    assert.doesNotMatch(html,new RegExp(bag.accessToken.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  }
});

test('MAIR-1293 the Admin entry needs a session JWT whose signature checks out against JWT_PUBLIC_KEY',async()=>{
  const adminEntry=async()=>/<button[^>]*data-admin="true"/.test(renderToStaticMarkup(await Layout({children:React.createElement(Shell,{isAdmin:false,hrefs:{admin:'/admin'}},'Page content')})));
  const unsigned='e30.'+Buffer.from(JSON.stringify({exp:4102444800,role:'Admin',iss:'mairie360-core',aud:'mairie360',sub:'2'})).toString('base64url')+'.signature';
  for(const token of [forgedSessionJwt({role:'Admin'}),unsigned,signedSessionJwt({role:'Admin',exp:1})]) {
    bag.accessToken=token;
    assert.equal(await adminEntry(),false,token.slice(0,12));
  }
  const key=process.env.JWT_PUBLIC_KEY;
  try {
    delete process.env.JWT_PUBLIC_KEY;
    bag.accessToken=signedSessionJwt({role:'Admin'});
    assert.equal(await adminEntry(),false,'no key configured: no trusted role');
  } finally { process.env.JWT_PUBLIC_KEY=key; }
  bag.accessToken=signedSessionJwt({role:'Admin'});
  assert.equal(await adminEntry(),true);
});
