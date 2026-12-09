import { createClient } from 'npm:@supabase/supabase-js@2.115.0';
import { createHandler } from './handler.mjs';
import giveImages from './give-images.json' with { type: 'json' };
import { sessionId } from './session.mjs';
import { createPayloadReader } from './payload-cache.mjs';
// Service key is read only in the deployed Edge Function, never in the browser.
const url = Deno.env.get('SUPABASE_URL');
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (!url || !key) throw new Error('Backend configuration is missing.');
const admin = createClient(url, key, {auth:{persistSession:false, autoRefreshToken:false}});
// The directory changes only when it is imported again. Keep the parsed copy between requests
// and ask the database only whether its stamp has moved.
const readPayload = createPayloadReader({
  async readStamp() {
    const {data,error} = await admin.from('fanmap_member_payload').select('updated_at').eq('id','directory').maybeSingle();
    if(error)throw error;return data?.updated_at ?? null;
  },
  async readPayload() {
    const {data,error} = await admin.from('fanmap_member_payload').select('payload,updated_at').eq('id','directory').maybeSingle();
    if(error)throw error;return data?.payload ? {payload:data.payload,stamp:data.updated_at} : null;
  },
  decorate: (payload: Record<string, unknown>) => ({...payload,giveImages}),
});
Deno.serve(createHandler({
  async verify(token: string) {
    // getUser validates the token with Auth. Never authorize from decoded claims
    // alone, getSession(), user metadata, a browser flag, or the publishable key.
    const {data,error} = await admin.auth.getUser(token);
    if(error || !data.user)throw new Error('Invalid session.');
    const sid=sessionId(token,data.user.id);
    if(!sid)throw new Error('Missing session.');
    const {data:current,error:sessionError}=await admin.rpc('fanmap_session_active',{member_id:data.user.id,session_id:sid});
    if(sessionError || current!==true)throw new Error('Session revoked or account disabled.');
    const {data:profile,error:profileError} = await admin.from('fanmap_profiles').select('id').eq('id',data.user.id).maybeSingle();
    if(profileError)throw profileError;
    return {...data.user,profile:!!profile};
  },
  async rateLimit(uid: string) {
    const {data,error} = await admin.rpc('fanmap_take_request',{member_id:uid});
    if(error)throw error;return data === true;
  },
  readPayload,
  async readState(uid: string) {
    const {data,error} = await admin.from('fanmap_member_state').select('state,updated_at').eq('user_id',uid).maybeSingle();
    if(error)throw error;return {state:data?.state || {}, revision:data?.updated_at ?? null};
  },
  async saveState(uid: string,state: object,expected: string|null) {
    const table=admin.from('fanmap_member_state');
    const next=new Date(Math.max(Date.now(),expected ? Date.parse(expected)+1 : 0)).toISOString();
    const write=expected===null ? table.insert({user_id:uid,state,updated_at:next}) :
      table.update({state,updated_at:next}).eq('user_id',uid).eq('updated_at',expected);
    const {data,error}=await write.select('updated_at').maybeSingle();
    if(error?.code==='23505')return null;
    if(error)throw error;
    return data?.updated_at ?? null;
  },
  async listEvents(team:string,viewer:string,invitation:string|null) {
    const {data,error}=await admin.rpc('fanmap_visible_gatherings',{team,viewer,invitation});if(error)throw error;return data;
  },
  async publishEvent(row:{id:string,host_id:string}) {
    const {error}=await admin.from('fanmap_gatherings').insert(row);
    if(error?.code==='23505'){
      const existing=await admin.from('fanmap_gatherings').select('id').eq('id',row.id).eq('host_id',row.host_id).maybeSingle();
      if(existing.data)return;
    }
    if(error)throw error;
  },
  async editEvent(row:{id:string,host_id:string}) {
    const {id,host_id,...changes}=row;
    const {data,error}=await admin.from('fanmap_gatherings').update(changes).eq('id',id).eq('host_id',host_id).eq('cancelled',false).select('id').maybeSingle();
    if(error)throw error;return !!data;
  },
  async cancelEvent(id:string,owner:string) {
    const {data,error}=await admin.from('fanmap_gatherings').update({cancelled:true}).eq('id',id).eq('host_id',owner).select('id').maybeSingle();
    if(error)throw error;return !!data;
  },
  async rsvp(gathering:string,viewer:string,choice:string) {
    const {data,error}=await admin.rpc('fanmap_set_rsvp',{gathering,viewer,choice});if(error)throw error;return data;
  },
  async readShare(id: string) {
    const {data,error} = await admin.from('fanmap_member_shares').select('pin').eq('id',id).is('revoked_at',null).gt('expires_at',new Date().toISOString()).maybeSingle();
    if(error)throw error;return data?.pin || null;
  },
  async createShare(uid: string,pin: object) {
    const {data,error} = await admin.from('fanmap_member_shares').insert({owner_id:uid,pin}).select('id').single();
    if(error)throw error;return data.id;
  }
}));
