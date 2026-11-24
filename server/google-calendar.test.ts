import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createAuthorizationRequest,googleEventId,syncDecision,validState} from './google-calendar.ts'

test('OAuth request binds state and PKCE to the callback URI',()=>{
  const redirect='http://localhost:54321/functions/v1/google-calendar/callback'
  const request=createAuthorizationRequest('example',redirect)
  const params=new URL(request.url).searchParams
  assert.equal(params.get('redirect_uri'),redirect)
  assert.equal(params.get('code_challenge_method'),'S256')
  assert.notEqual(params.get('code_challenge'),request.verifier)
  assert.equal(validState(request.state,request.state,request.expiresAt),true)
  assert.equal(validState(request.state,'invalid',request.expiresAt),false)
  assert.equal(validState(request.state,request.state,request.expiresAt,request.expiresAt),false)
})
test('export retries have stable IDs and concurrent edits are flagged',()=>{
  const id='16a4a3e1-f892-4c92-a8a0-3cfc52c2efe5'
  assert.equal(googleEventId(id),'ul16a4a3e1f8924c92a8a03cfc52c2efe5')
  assert.throws(()=>googleEventId('invalid'))
  assert.equal(syncDecision(true,true),'conflict')
  assert.equal(syncDecision(true,false),'push')
  assert.equal(syncDecision(false,true),'pull')
  assert.equal(syncDecision(false,false),'unchanged')
})