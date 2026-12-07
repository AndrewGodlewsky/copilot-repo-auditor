import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalHost, compareAccounts } from '../src/identity.mjs';
import { createDiagnostics, diagnosticError } from '../src/diagnostics.mjs';
const account = { isAuthenticated: true, login: 'private-person', host: 'github.com' };

test('equivalent HTTPS origins compare equal without accepting other hosts or URL components', () => {
  for (const host of ['github.com','GITHUB.COM','https://github.com','HTTPS://GitHub.Com/','https://github.com:443',' github.com/ ']) {
    assert.equal(canonicalHost(host),'github.com');
    assert.equal(compareAccounts(account,{...account,login:'PRIVATE-PERSON',host},'collector-to-copilot').reason,'match');
  }
  for (const host of ['http://github.com','https://github.com/private','https://github.com?token=secret','https://github.com#account','https://user@github.com','https://github.com\\@evil.test','https://%67ithub.com','https://github.com:99999',{},null,'']) assert.equal(canonicalHost(host),null,JSON.stringify(host));
  for (const host of ['https://github.com.evil.test','https://api.github.com','https://github.com:444','https://enterprise.test']) assert.equal(compareAccounts(account,{...account,host},'collector-to-copilot').reason,'host-mismatch');
});

test('different and incomplete identities stay blocked, and diagnostics exclude names and raw fields', () => {
  assert.equal(compareAccounts(account,{...account,login:'different'},'collector-to-copilot').reason,'login-mismatch');
  for (const actual of [null,{...account,isAuthenticated:false},{...account,login:''},{...account,login:{}},{...account,host:null}]) assert.equal(compareAccounts(account,actual,'collector-to-copilot').reason,'actual-unavailable');
  assert.equal(compareAccounts(null,account,'collector-to-copilot').reason,'expected-unavailable');
  const identity = {...compareAccounts(account,{...account,login:'different'},'collector-to-copilot'),token:'private-token',login:'private-person',host:'private-host'};
  const error=Object.assign(new Error('Identity check failed.'),{code:'REVIEW_IDENTITY',identity});
  const logs=createDiagnostics();
  logs.record('review.progress',{stage:'sdk-auth',outcome:'failed',error:diagnosticError(error)});
  logs.record('review.progress',{stage:'sdk-auth',outcome:'verified',identity});
  const entries=logs.snapshot().entries;
  assert.equal(entries[0].error.identity.reason,'login-mismatch'); assert.equal(entries[0].error.identity.loginMatch,false);
  assert.equal(entries[1].identity.expectedHostFormat,'hostname'); assert.equal(entries[1].outcome,'verified');
  assert.doesNotMatch(JSON.stringify(entries),/private-token|private-person|private-host/);
});
