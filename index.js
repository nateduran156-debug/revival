const {Client,GatewayIntentBits,REST,Routes,SlashCommandBuilder,EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,ChannelType,PermissionFlagsBits,AttachmentBuilder}=require('discord.js');
const {Pool}=require('pg');
const sharp=require('sharp');
const {syncEmojis}=require('./emoji-uploader');
const {getGroups,groupLines}=require('./roblox-groups');
const {transcript,sendLog}=require('./advanced-logs');
const client=new Client({intents:[GatewayIntentBits.Guilds,...(process.env.MESSAGE_CONTENT_INTENT==='true'?[GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent]:[])]});
if(!process.env.DISCORD_TOKEN||!process.env.DATABASE_URL) throw Error('Set DISCORD_TOKEN and DATABASE_URL');
const db=new Pool({connectionString:process.env.DATABASE_URL});
let emojis={};
const roleIds=key=>(process.env[key]||'').split(',').map(x=>x.trim()).filter(Boolean);
async function hasWhitelist(i,section){
 if(roleIds('FOUNDER_USER_IDS').includes(i.user.id))return true;
 const roles=i.member?.roles?.cache;
 if(roles&&roleIds('WHITELIST_FOUNDER_ROLE_IDS').some(id=>roles.has(id)))return true;
 const roleAllowed=!!roles&&[...roleIds('WHITELIST_ALL_ROLE_IDS'),...roleIds('WHITELIST_'+section.toUpperCase()+'_ROLE_IDS')].some(id=>roles.has(id));
 if(roleAllowed)return true;
 const rows=(await q('SELECT section FROM user_whitelists WHERE guild_id=$1 AND user_id=$2',[i.guildId,i.user.id])).rows;
 const sections=new Set(rows.map(x=>x.section));
 if(sections.has('FOUNDER'))return true;
 if(sections.has('RWL')&&['ROBLOX','MODERATION','RWL'].includes(section))return true;
 return sections.has(section);
}
async function isFounder(i){
 if(roleIds('FOUNDER_USER_IDS').includes(i.user.id))return true;
 const roles=i.member?.roles?.cache;
 if(roles&&[...roleIds('WHITELIST_ALL_ROLE_IDS'),...roleIds('WHITELIST_FOUNDER_ROLE_IDS')].some(id=>roles.has(id)))return true;
 const row=(await q("SELECT 1 FROM user_whitelists WHERE guild_id=$1 AND user_id=$2 AND section='FOUNDER'",[i.guildId,i.user.id])).rows[0];
 return !!row;
}
const commandSection=name=>({
 ticketpanel:'TICKETS',ticketclose:'TICKETS',ticket:'TICKETS',
 profile:'ROBLOX',check:'ROBLOX',rankcheck:'ROBLOX',group:'ROBLOX',setgroup:'ROBLOX',
 blacklist:'MODERATION',verify:'MODERATION',unverify:'MODERATION',verifiedrole:'MODERATION',
 logchannel:'LOGS',staff:'LOGS',history:'LOGS'
})[name]||'ROBLOX';
const q=(s,p=[])=>db.query(s,p);
const guild=()=>process.env.ROBLOX_GROUP_ID;
async function verifiedRole(g){const row=(await q('SELECT verified_role_id FROM guild_settings WHERE guild_id=$1',[g])).rows[0];return row?.verified_role_id||process.env.VERIFIED_ROLE_ID||'1537682842954236025';}
const icon=(key)=>emojis[key]||'';
const embed=(title,desc)=>{
 const key=/ticket|verification/i.test(title)?'ticket':/group/i.test(title)?'group':/blacklist/i.test(title)?'blacklist':/rank/i.test(title)?'rank':/profile|roblox/i.test(title)?'roblox':'staff';
 const symbol=icon(key)||icon('staff');
 return new EmbedBuilder().setColor(0xeeeeee).setTitle((symbol?symbol+' ':'')+title.slice(0,200)).setDescription(desc||'—');
};
const userOpt=o=>o.setName('user').setDescription('Discord member').setRequired(true);
const str=(o)=>o.setName('roblox').setDescription('Roblox username').setRequired(true);
const commands=[];
function cmd(name,desc,opts){let c=new SlashCommandBuilder().setName(name).setDescription(desc);if(opts) opts(c);commands.push(c.toJSON());}
cmd('ticketpanel','Post the ticket panel');
cmd('ticketclose','Close the current ticket');
cmd('logchannel','Configure ticket logs',c=>c.addSubcommand(x=>x.setName('set').setDescription('Set ticket log channel').addChannelOption(o=>o.setName('channel').setDescription('Log channel').addChannelTypes(ChannelType.GuildText).setRequired(true))).addSubcommand(x=>x.setName('view').setDescription('Show log channel')).addSubcommand(x=>x.setName('clear').setDescription('Disable ticket logs')));
cmd('profile','Show a Roblox profile',c=>c.addStringOption(str));
cmd('check','Check a Roblox profile',c=>c.addStringOption(str));
cmd('rankcheck','Check Roblox group rank',c=>c.addStringOption(str));
cmd('group','Show configured group');
cmd('setgroup','Set the Roblox group for this server',c=>c.addStringOption(o=>o.setName('group').setDescription('Roblox group ID or community URL').setRequired(true)));
cmd('ticket','Manage ticket',c=>c.addSubcommand(s=>s.setName('close').setDescription('Close ticket')).addSubcommand(s=>s.setName('add').setDescription('Add member').addUserOption(userOpt)).addSubcommand(s=>s.setName('remove').setDescription('Remove member').addUserOption(userOpt)).addSubcommand(s=>s.setName('reopen').setDescription('Reopen ticket')));
cmd('blacklist','Manage blacklist',c=>c.addSubcommand(s=>s.setName('add').setDescription('Add entry').addStringOption(o=>o.setName('id').setDescription('Roblox user or group ID').setRequired(true)).addStringOption(o=>o.setName('type').setDescription('Entry type').setRequired(true).addChoices({name:'user',value:'user'},{name:'group',value:'group'})).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true))).addSubcommand(s=>s.setName('remove').setDescription('Remove entry').addStringOption(o=>o.setName('id').setDescription('ID').setRequired(true)).addStringOption(o=>o.setName('type').setDescription('Type').setRequired(true).addChoices({name:'user',value:'user'},{name:'group',value:'group'}))).addSubcommand(s=>s.setName('list').setDescription('List entries')).addSubcommand(s=>s.setName('check').setDescription('Check Roblox username').addStringOption(str)));
cmd('verifiedrole','Configure the verification role',c=>c.addSubcommand(x=>x.setName('set').setDescription('Set verified role').addRoleOption(o=>o.setName('role').setDescription('Verified role').setRequired(true))).addSubcommand(x=>x.setName('view').setDescription('Show verified role')).addSubcommand(x=>x.setName('clear').setDescription('Clear verified role')));
cmd('verify','Mark member verified',c=>c.addUserOption(userOpt));
cmd('unverify','Remove verified role',c=>c.addUserOption(userOpt));
cmd('staff','Show staff activity');
cmd('history','Show member audit history',c=>c.addUserOption(userOpt));
cmd('rwl','Add a member to the Roblox/moderation whitelist',c=>c.addUserOption(userOpt));
cmd('founder','Add or remove a founder whitelist member',c=>c.addUserOption(userOpt).addStringOption(o=>o.setName('action').setDescription('Add or remove founder access').setRequired(false).addChoices({name:'add',value:'add'},{name:'remove',value:'remove'})));
cmd('wl','Generate a whitelist report image',c=>c.addUserOption(o=>o.setName('user').setDescription('Member to inspect').setRequired(false)));
async function audit(i,action,target){await q('INSERT INTO audit(guild_id,actor,target,action) VALUES($1,$2,$3,$4)',[i.guildId,i.user.id,target,action]);try{const id=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;if(id)await sendLog(i.guild,id,'Management action',i.user.id,'Action: '+action+'\nTarget: '+target+'\nChannel: '+i.channelId);}catch(e){console.error('Audit delivery failed',e.message);}}
async function roblox(name){let r=await fetch('https://users.roblox.com/v1/usernames/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usernames:[name],excludeBannedUsers:false})});if(!r.ok)throw Error('Roblox lookup failed');let u=(await r.json()).data[0];if(!u)throw Error('Roblox user not found');return u;}
async function profile(g,username){const u=await roblox(username);return {roblox_id:String(u.id),username:u.name,groups:await getGroups(u.id)};}
async function card(p,guildId){
 const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
 let avatar='';
 try{
  const r=await fetch('https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds='+p.roblox_id+'&size=420x420&format=Png&isCircular=false');
  const url=(await r.json()).data?.[0]?.imageUrl;
  if(url){const a=await fetch(url);if(a.ok)avatar='data:image/png;base64,'+Buffer.from(await a.arrayBuffer()).toString('base64');}
 }catch(e){console.error('Avatar unavailable',e.message);}
 const groups=p.groups||[],shown=groups.slice(0,16),rowH=54,top=270,height=Math.max(440,top+shown.length*rowH+86);
 const rows=shown.map((g,n)=>{const y=top+n*rowH;const nm=esc(String(g.name).slice(0,58));const rank=esc(String(g.rank||'Member').slice(0,34));return '<rect x="48" y="'+y+'" width="1104" height="46" rx="10" fill="'+(n%2?'#171717':'#202020')+'"/><text x="70" y="'+(y+29)+'" fill="#eeeeee" font-size="20" font-weight="bold">'+nm+'</text><text x="1128" y="'+(y+29)+'" fill="#aaaaaa" font-size="18" text-anchor="end">'+rank+'</text>';}).join('');
 const extra=groups.length>shown.length?'<text x="600" y="'+(top+shown.length*rowH+28)+'" fill="#aaaaaa" font-size="17" text-anchor="middle">+'+(groups.length-shown.length)+' more memberships · see attached file</text>':'';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="'+height+'" viewBox="0 0 1200 '+height+'"><rect x="3" y="3" width="1194" height="'+(height-6)+'" rx="28" fill="#111111" stroke="#dddddd" stroke-width="4"/><path d="M35 37 H1165" stroke="#dddddd" stroke-opacity=".35" stroke-width="2"/>'+(avatar?'<clipPath id="av"><rect x="48" y="64" width="150" height="150" rx="22"/></clipPath><image x="48" y="64" width="150" height="150" clip-path="url(#av)" xlink:href="'+avatar+'"/>':'<rect x="48" y="64" width="150" height="150" rx="22" fill="#292929"/>')+'<g font-family="DejaVu Sans, sans-serif"><text x="230" y="91" fill="#dddddd" font-size="21" font-weight="bold">XTRIGGERBOT  /  ROBLOX GROUP CHECK</text><text x="230" y="145" fill="#ffffff" font-size="42" font-weight="bold">'+esc(p.username)+'</text><text x="230" y="184" fill="#aaaaaa" font-size="20">USER ID  ·  '+esc(p.roblox_id)+'</text><text x="1150" y="220" fill="#dddddd" font-size="19" text-anchor="end">'+groups.length+' PUBLIC GROUPS</text><path d="M48 240 H1152" stroke="#555555" stroke-width="2"/><text x="70" y="258" fill="#aaaaaa" font-size="14" font-weight="bold">GROUP</text><text x="1128" y="258" fill="#aaaaaa" font-size="14" font-weight="bold" text-anchor="end">RANK</text>'+rows+extra+(groups.length?'':'<text x="600" y="'+(top+42)+'" fill="#aaaaaa" font-size="22" text-anchor="middle">No public group memberships found</text>')+'</g></svg>';
 return new AttachmentBuilder(await sharp(Buffer.from(svg)).png().toBuffer(),{name:'roblox-groups.png'});
}
async function show(i,u,account=null){
 let p=account?{roblox_id:String(account.id),username:account.name,groups:await getGroups(account.id)}:await profile(i.guildId,i.options.getString('roblox'));
 if(!p)return {content:'Roblox profile unavailable.'};
 const all=p.groups||[],lines=all.map((g,n)=>(n+1)+'. '+g.name+' — '+g.rank+' ('+g.url+')').join('\n');
 const files=[await card(p,i.guildId)];
 if(all.length>16)files.push(new AttachmentBuilder(Buffer.from(lines),{name:'all-roblox-groups.txt'}));
 const description='> **'+p.username+'** · '+all.length+' public group memberships'+(all.length>16?'\n> First 16 shown in the image; full list attached.':'');
 return {files,embeds:[embed('Roblox group check',description).setImage('attachment://roblox-groups.png')],_chunks:[]};
}
async function ticketLog(i,action,ch,owner,files=[]){
 const id=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;
 if(!id)return;
 await sendLog(i.guild,id,'Ticket '+action,i.user.id,'Channel: '+ch.name+' ('+ch.id+')\\nMember: <@'+owner+'> ('+owner+')',files);
}
async function commandLog(i){
 try{const id=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;
 if(id)await sendLog(i.guild,id,'Command used',i.user.id,'/'+i.commandName+(i.options.getSubcommand(false)?' '+i.options.getSubcommand(false):'')+'\\nChannel: '+i.channelId);
 }catch(e){console.error('Command log failed',e.message);}
}
async function closeTicket(i){
 const ch=i.channel;if(!ch?.topic?.startsWith('revival:')||ch.topic.startsWith('revival:closed:'))return i.editReply('Not an open ticket.');
 const owner=ch.topic.split(':')[1];
 const logId=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;
 if(!logId)return i.editReply('Set /logchannel set before closing so the transcript can be saved.');
 if(logId===ch.id)return i.editReply('Use a separate log channel before closing.');
 const file=await transcript(ch);
 await ticketLog(i,'transcript',ch,owner,[file]);
 await audit(i,'ticket close and delete',owner);
 await ch.delete('Ticket closed by '+i.user.tag);
 return i.editReply('Ticket closed and deleted. Transcript saved to the log channel.');
}
async function ticket(i,account){let existing=i.guild.channels.cache.find(c=>c.topic==='revival:'+i.user.id);if(existing)return i.editReply({content:'Your ticket is already open: '+existing});let ch=await i.guild.channels.create({name:'ticket-'+i.user.username.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,60),type:ChannelType.GuildText,parent:process.env.TICKET_CATEGORY_ID||undefined,topic:'revival:'+i.user.id,permissionOverwrites:[{id:i.guild.id,deny:[PermissionFlagsBits.ViewChannel]},{id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},{id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ManageChannels]},...(process.env.STAFF_ROLE_ID?[{id:process.env.STAFF_ROLE_ID,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}]:[])]});await i.editReply({content:'Ticket opened: '+ch});let p=await show(i,i.user,account);delete p._chunks;await ch.send({content:'Ticket opened by '+i.user+'\nRoblox profile submitted for review.',...p});
 const url='https://www.roblox.com/communities/579280638/1200';
 await ch.send({content:'**Roblox group**\\n'+url+'\\nPlease request to join the group, then click the button below to notify staff.',components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel('I requested to join').setStyle(ButtonStyle.Secondary).setCustomId('group_requested'),new ButtonBuilder().setLabel('Open group').setStyle(ButtonStyle.Link).setURL(url))]});await ch.send({embeds:[embed('Verification review','> Staff only — review server access.')],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('review:server:yes').setLabel('Let in server').setEmoji(emojis.success?{id:emojis.success.match(/:(\d+)>/)?.[1]}:'✅').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('review:server:no').setLabel('Deny server').setEmoji(emojis.error?{id:emojis.error.match(/:(\d+)>/)?.[1]}:'❌').setStyle(ButtonStyle.Secondary))]});await ticketLog(i,'opened',ch,i.user.id);}
client.once('ready',async()=>{try{await q('CREATE TABLE IF NOT EXISTS user_whitelists(guild_id text NOT NULL,user_id text NOT NULL,section text NOT NULL,added_by text NOT NULL,created_at timestamptz DEFAULT now(),PRIMARY KEY(guild_id,user_id,section)); CREATE TABLE IF NOT EXISTS blacklist(guild_id text,id text,type text,reason text,PRIMARY KEY(guild_id,id,type)); CREATE TABLE IF NOT EXISTS audit(id bigserial PRIMARY KEY,guild_id text,actor text,target text,action text,created timestamptz DEFAULT now()); CREATE TABLE IF NOT EXISTS verified_accounts(guild_id text NOT NULL,discord_user_id text NOT NULL,roblox_user_id text NOT NULL,roblox_username text NOT NULL,status text NOT NULL DEFAULT \'pending\',submitted_at timestamptz NOT NULL DEFAULT now(),verified_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(guild_id,discord_user_id)); CREATE INDEX IF NOT EXISTS verified_accounts_roblox_idx ON verified_accounts(guild_id,roblox_user_id); CREATE TABLE IF NOT EXISTS verification_history(id bigserial PRIMARY KEY,guild_id text NOT NULL,discord_user_id text NOT NULL,roblox_user_id text NOT NULL,roblox_username text NOT NULL,event text NOT NULL,actor_discord_user_id text,created_at timestamptz NOT NULL DEFAULT now())');await q('CREATE TABLE IF NOT EXISTS guild_settings(guild_id text PRIMARY KEY, ticket_log_channel_id text); ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS roblox_group_id text; ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS verified_role_id text');try{emojis=await syncEmojis(client,sharp);client.revivalIcons=emojis;}catch(e){console.error('Emoji sync failed',e.message);}await client.application.commands.set(commands);console.log('Ready',client.user.tag);}catch(e){console.error(e);}});
client.on('interactionCreate',async i=>{try{if(!i.guild)return;if(i.isButton()){if(i.customId.startsWith('review:')){if(!await hasWhitelist(i,'MODERATION'))return i.reply({content:'RWL or founder whitelist required to approve or deny tickets.',ephemeral:true});const ch=i.channel;if(!ch?.topic?.startsWith('revival:')||ch.topic.startsWith('revival:closed:'))return i.reply({content:'Open ticket required.',ephemeral:true});await i.deferReply({ephemeral:true});const [,kind,decision]=i.customId.split(':');if(kind!=='server'||!['yes','no'].includes(decision))return i.editReply('This review action is no longer available.');const owner=ch.topic.split(':')[1];const m=await i.guild.members.fetch(owner);if(decision==='no'){if(!m.kickable)return i.editReply('Bot cannot kick this member. Check role hierarchy and permissions.');const saved=(await q('SELECT roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,owner])).rows[0];await m.kick('Ticket review: '+kind+' denied');if(saved){await q('UPDATE verified_accounts SET status=\'denied\',updated_at=now() WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,owner]);await q('INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,\'denied\',$5)',[i.guildId,owner,saved.roblox_user_id,saved.roblox_username,i.user.id]);}}else if(kind==='server'){const role=await verifiedRole(i.guildId);await m.roles.add(role);const saved=(await q('SELECT roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,owner])).rows[0];if(saved){await q('UPDATE verified_accounts SET status=\'verified\',verified_at=now(),updated_at=now() WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,owner]);await q('INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,\'approved\',$5)',[i.guildId,owner,saved.roblox_user_id,saved.roblox_username,i.user.id]);}}await audit(i,'review '+kind+' '+decision,owner);await ch.send({embeds:[embed('Review updated','> '+kind+' — '+(decision==='yes'?'approved':'denied')+'\n> Member: <@'+owner+'>\n> Staff: <@'+i.user.id+'>')],allowedMentions:{parse:[]}});return i.editReply(kind+' review recorded.');}if(i.customId==='open_ticket'){const modal=new ModalBuilder().setCustomId('ticket_profile').setTitle('Open verification ticket').addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('roblox').setLabel('Roblox username').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20)));return await i.showModal(modal);}if(i.customId==='group_requested'){const ch=i.channel;if(!ch?.topic?.startsWith('revival:')||ch.topic.startsWith('revival:closed:'))return i.reply({content:'This button only works in an open ticket.',ephemeral:true});const owner=ch.topic.split(':')[1];if(i.user.id!==owner)return i.reply({content:'Only the person who opened this ticket can confirm the group request.',ephemeral:true});await i.update({content:'Request confirmation sent.',components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('group_requested_done').setLabel('Group request confirmed').setStyle(ButtonStyle.Secondary).setDisabled(true))]});await ch.send({content:'<@1456824205545967713> — '+i.user+' has requested to join the Roblox group.',allowedMentions:{users:['1456824205545967713']}});return;}if(i.customId==='group_requested_done')return i.reply({content:'Your group request has already been confirmed.',ephemeral:true});if(i.customId.startsWith('groups:')){if(!await hasWhitelist(i,'ROBLOX'))return i.reply({content:'You are not whitelisted for Roblox lookups.',ephemeral:true});let [,uid,n]=i.customId.split(':');let p={roblox_id:uid,username:'Roblox user '+uid,groups:await getGroups(uid)};let lines=groupLines(p.groups),chunks=[],s='';for(let l of lines){if(s.length+l.length>3300){chunks.push(s);s='';}s+=l+'\n';}if(s)chunks.push(s);let k=Number(n);return i.reply({ephemeral:true,embeds:[embed('Roblox groups',(icon('group')+' **'+p.username+'**\n'+(chunks[k]||'No more groups')).trim())],components:k+1<chunks.length?[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('groups:'+uid+':'+(k+1)).setLabel('Next groups').setStyle(ButtonStyle.Secondary))]:[]});}return;}
if(i.isModalSubmit()&&i.customId==='ticket_profile'){await i.deferReply({ephemeral:true});let account=await roblox(i.fields.getTextInputValue('roblox').trim());await q('INSERT INTO verified_accounts(guild_id,discord_user_id,roblox_user_id,roblox_username,status,submitted_at,verified_at,updated_at) VALUES($1,$2,$3,$4,\'pending\',now(),NULL,now()) ON CONFLICT(guild_id,discord_user_id) DO UPDATE SET roblox_user_id=EXCLUDED.roblox_user_id,roblox_username=EXCLUDED.roblox_username,status=\'pending\',submitted_at=now(),verified_at=NULL,updated_at=now()',[i.guildId,i.user.id,String(account.id),account.name]);await q('INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,\'submitted\',$2)',[i.guildId,i.user.id,String(account.id),account.name]);return await ticket(i,account);}if(!i.isChatInputCommand())return;let n=i.commandName;if(!['rwl','founder','wl'].includes(n)&&!await hasWhitelist(i,commandSection(n)))return i.reply({content:'You are not whitelisted for the '+commandSection(n).toLowerCase()+' commands.',ephemeral:true});await i.deferReply({ephemeral:true});let u=i.options.getUser('user'),sub=i.options.getSubcommand(false);await commandLog(i);

if(n==='rwl'||n==='founder'){
 if(!await isFounder(i))return i.editReply('Founder whitelist required to manage whitelist access.');
 const target=i.options.getUser('user');
 if(n==='rwl'){
  await q("INSERT INTO user_whitelists(guild_id,user_id,section,added_by) VALUES($1,$2,'RWL',$3) ON CONFLICT(guild_id,user_id,section) DO UPDATE SET added_by=EXCLUDED.added_by,created_at=now()",[i.guildId,target.id,i.user.id]);
  await audit(i,'RWL whitelist granted',target.id);
  return i.editReply('Added '+target+' to the RWL whitelist. They can use Roblox and moderation commands and ticket review buttons.');
 }
 const action=i.options.getString('action')||'add';
 if(target.id===i.user.id&&action==='remove')return i.editReply('You cannot remove your own founder access.');
 if(action==='remove'){
  await q("DELETE FROM user_whitelists WHERE guild_id=$1 AND user_id=$2 AND section='FOUNDER'",[i.guildId,target.id]);
  await audit(i,'Founder whitelist removed',target.id);
  return i.editReply('Removed '+target+' from the founder whitelist.');
 }
 await q("INSERT INTO user_whitelists(guild_id,user_id,section,added_by) VALUES($1,$2,'FOUNDER',$3) ON CONFLICT(guild_id,user_id,section) DO UPDATE SET added_by=EXCLUDED.added_by,created_at=now()",[i.guildId,target.id,i.user.id]);
 await audit(i,'Founder whitelist granted',target.id);
 return i.editReply('Added '+target+' to the founder whitelist. Founder access bypasses all command section checks.');
}
if(n==='wl'){
 if(!await isFounder(i))return i.editReply('Founder whitelist required to view whitelist reports.');
 const target=i.options.getUser('user')||i.user;
 const rows=(await q('SELECT section,added_by,created_at FROM user_whitelists WHERE guild_id=$1 AND user_id=$2 ORDER BY section',[i.guildId,target.id])).rows;
 const roleSections=[];
 const roleCache=(await i.guild.members.fetch(target.id)).roles.cache;
 if(roleIds('WHITELIST_ALL_ROLE_IDS').some(id=>roleCache.has(id)))roleSections.push('ALL SECTIONS (role)');
 for(const section of ['OCR','TICKETS','ROBLOX','MODERATION','LOGS','FOUNDER']){
  if(roleIds('WHITELIST_'+section+'_ROLE_IDS').some(id=>roleCache.has(id)))roleSections.push(section+' (role)');
 }
 const entries=[...rows.map(x=>({section:x.section,by:x.added_by})),...roleSections.map(x=>({section:x.section,by:'Role configuration'}))];
 const labels=entries.map(x=>x.section==='RWL'?'RWL · Roblox + Moderation':x.section);
 const lines=labels.length?labels.map((x,k)=>'<text x="72" y="'+(245+k*58)+'" fill="#eeeeee" font-size="24" font-weight="bold">'+String(k+1).padStart(2,'0')+'  '+x.replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</text><text x="1125" y="'+(245+k*58)+'" fill="#999999" font-size="16" text-anchor="end">by '+(entries[k].by==='Role configuration'?'ROLE':entries[k].by)+'</text>').join(''):'<text x="600" y="260" fill="#aaaaaa" font-size="24" text-anchor="middle">No whitelist entries</text>';
 const height=Math.max(360,310+entries.length*58);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="'+height+'" viewBox="0 0 1200 '+height+'"><rect x="4" y="4" width="1192" height="'+(height-8)+'" rx="28" fill="#111111" stroke="#dddddd" stroke-width="4"/><text x="64" y="88" fill="#dddddd" font-size="22" font-family="DejaVu Sans" font-weight="bold">XTRIGGERBOT  /  WHITELIST REPORT</text><text x="64" y="158" fill="#ffffff" font-size="38" font-family="DejaVu Sans" font-weight="bold">'+target.username.replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</text><text x="64" y="195" fill="#999999" font-size="18" font-family="DejaVu Sans">DISCORD ID  ·  '+target.id+'</text><path d="M64 215 H1136" stroke="#555555" stroke-width="2"/><g font-family="DejaVu Sans">'+lines+'</g></svg>';
 const file=new AttachmentBuilder(await sharp(Buffer.from(svg)).png().toBuffer(),{name:'whitelist-report.png'});
 return i.editReply({embeds:[embed('Whitelist report','> **'+target.username+'** · '+entries.length+' whitelist entries').setImage('attachment://whitelist-report.png')],files:[file]});
}

if(n==='logchannel'){

 if(sub==='set'){const ch=i.options.getChannel('channel');const me=await i.guild.members.fetchMe();if(!ch.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks]))return i.editReply('Give the bot View Channel, Send Messages and Embed Links in that channel first.');
 await q('INSERT INTO guild_settings(guild_id,ticket_log_channel_id) VALUES($1,$2) ON CONFLICT(guild_id) DO UPDATE SET ticket_log_channel_id=EXCLUDED.ticket_log_channel_id',[i.guildId,ch.id]);return i.editReply('Ticket logs set to '+ch);}
 if(sub==='clear'){await q('UPDATE guild_settings SET ticket_log_channel_id=NULL WHERE guild_id=$1',[i.guildId]);return i.editReply('Ticket logs disabled.');}
 const id=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;return i.editReply(id?'Ticket logs: <#'+id+'>':'No log channel configured.');
}
if(n==='ticketpanel') {await i.channel.send({embeds:[embed('Verification',(icon('ticket')||icon('staff'))+' **Open a ticket to get started.**\n> Staff will review your account in a private channel.')],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('open_ticket').setLabel('Open ticket').setStyle(ButtonStyle.Secondary))]});return i.editReply('Panel posted.');}
if(['profile','check','rankcheck'].includes(n)){let p=await show(i,u);delete p._chunks;return i.editReply(p);}
if(n==='ticketclose')return await closeTicket(i);
if(n==='ticket'){let ch=i.channel;if(!ch.topic?.startsWith('revival:'))return i.editReply('Not a ticket.');let id=ch.topic.split(':').at(-1);if(sub==='close')return await closeTicket(i);if(sub==='reopen'){await ch.permissionOverwrites.edit(id,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true});await ch.setTopic('revival:'+id);await audit(i,'ticket reopen',id);await ticketLog(i,'reopened',ch,id);return i.editReply('Ticket reopened.');}let t=i.options.getUser('user');await ch.permissionOverwrites.edit(t.id,{ViewChannel:sub==='add',SendMessages:sub==='add'});await audit(i,'ticket '+sub,t.id);return i.editReply('Permissions updated.');}
if(n==='blacklist'){if(sub==='add'){await q('INSERT INTO blacklist VALUES($1,$2,$3,$4) ON CONFLICT(guild_id,id,type) DO UPDATE SET reason=EXCLUDED.reason',[i.guildId,i.options.getString('id'),i.options.getString('type'),i.options.getString('reason')]);await audit(i,'blacklist add',i.options.getString('id'));return i.editReply('Added.');}if(sub==='remove'){await q('DELETE FROM blacklist WHERE guild_id=$1 AND id=$2 AND type=$3',[i.guildId,i.options.getString('id'),i.options.getString('type')]);await audit(i,'blacklist remove',i.options.getString('id'));return i.editReply('Removed.');}let rows=(await q('SELECT * FROM blacklist WHERE guild_id=$1',[i.guildId])).rows;if(sub==='check'){let p=await profile(i.guildId,u);if(!p)return i.editReply('Profile unavailable.');rows=rows.filter(x=>x.type==='user'?x.id===p.roblox_id:p.groups.some(g=>String(g.id)===x.id));}return i.editReply(rows.map(x=>x.type+' '+x.id+' — '+x.reason).join('\n').slice(0,1900)||'No matches.');}
if(n==='verifiedrole'){

 if(sub==='view')return i.editReply('Verified role: <@&'+await verifiedRole(i.guildId)+'>');
 if(sub==='clear'){await q('UPDATE guild_settings SET verified_role_id=NULL WHERE guild_id=$1',[i.guildId]);return i.editReply('Override cleared; default role restored.');}
 const role=i.options.getRole('role');const me=await i.guild.members.fetchMe();
 if(role.id===i.guildId||role.managed||!me.permissions.has(PermissionFlagsBits.ManageRoles)||role.position>=me.roles.highest.position)return i.editReply('Bot cannot assign that role. Move its role above the verified role and grant Manage Roles.');
 await q('INSERT INTO guild_settings(guild_id,verified_role_id) VALUES($1,$2) ON CONFLICT(guild_id) DO UPDATE SET verified_role_id=EXCLUDED.verified_role_id',[i.guildId,role.id]);await audit(i,'verifiedrole set',role.id);return i.editReply('Verified role set to '+role+'.');
}
if(n==='verify'||n==='unverify'){let role=await verifiedRole(i.guildId);let m=await i.guild.members.fetch(u.id);if(n==='verify'){await m.roles.add(role);}else await m.roles.remove(role);await audit(i,n,u.id);return i.editReply('Updated role.');}
if(n==='setgroup'){

 const raw=i.options.getString('group').trim();const id=raw.match(/^\d+$/)?.[0]||raw.match(/^https:\/\/(?:www\.)?roblox\.com\/(?:communities|groups)\/(\d+)(?:[\/?#].*)?$/i)?.[1];
 if(!id)return i.editReply('Provide a valid Roblox group ID or community URL.');
 const res=await fetch('https://groups.roblox.com/v1/groups/'+id);if(!res.ok)return i.editReply('Group not found or Roblox is unavailable.');const g=await res.json();
 await q('INSERT INTO guild_settings(guild_id,roblox_group_id) VALUES($1,$2) ON CONFLICT(guild_id) DO UPDATE SET roblox_group_id=EXCLUDED.roblox_group_id',[i.guildId,id]);
 await audit(i,'setgroup',id);return i.editReply('Group set to '+g.name+'.');
}
if(n==='group'){const groupId=(await q('SELECT roblox_group_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.roblox_group_id||guild();if(!groupId)return i.editReply('Set /setgroup first.');let r=await fetch('https://groups.roblox.com/v1/groups/'+groupId);if(!r.ok)throw Error('Group lookup failed');let g=await r.json();return i.editReply({embeds:[embed(g.name,'[Open group](https://www.roblox.com/communities/'+g.id+')')]});}
if(n==='history'||n==='staff'){let rows=(await q('SELECT * FROM audit WHERE guild_id=$1 AND '+(n==='history'?'target':'actor')+'=$2 ORDER BY id DESC LIMIT 20',[i.guildId,n==='history'?u.id:i.user.id])).rows;return i.editReply(rows.map(x=>x.action+' — <@'+x.actor+'>').join('\n').slice(0,1900)||'No activity.');}
}catch(e){console.error(e);try{if(i.deferred)await i.editReply('Error: '+e.message.slice(0,150));else if(!i.replied)await i.reply({content:'Unable to complete request.',ephemeral:true});}catch{}}});
client.login(process.env.DISCORD_TOKEN);
