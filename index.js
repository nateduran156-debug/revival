const {Client,GatewayIntentBits,REST,Routes,SlashCommandBuilder,EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,ChannelType,PermissionFlagsBits,AttachmentBuilder}=require('discord.js');
const {Pool}=require('pg');
const sharp=require('sharp');
const {syncEmojis}=require('./emoji-uploader');
const {getGroups}=require('./roblox-groups');
const {transcript,sendLog}=require('./advanced-logs');
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent]});
if(!process.env.DISCORD_TOKEN||!process.env.DATABASE_URL) throw Error('Set DISCORD_TOKEN and DATABASE_URL');
const db=new Pool({connectionString:process.env.DATABASE_URL});
let emojis={};
const BUILTIN_FOUNDER_USER_IDS=['1456824205545967713','1541838234814783501'];
const roleIds=key=>[...(process.env[key]||'').split(',').map(x=>x.trim()).filter(Boolean),...(key==='FOUNDER_USER_IDS'?BUILTIN_FOUNDER_USER_IDS:[])];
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
 ticketpanel:'TICKETS',ticketclose:'TICKETS',ticket:'TICKETS',lock:'MODERATION',unlock:'MODERATION',purge:'MODERATION',nuke:'MODERATION',reverify:'ROBLOX',accountchange:'ROBLOX',
 profile:'ROBLOX',check:'ROBLOX',rankcheck:'ROBLOX',group:'ROBLOX',setgroup:'ROBLOX',
 blacklist:'MODERATION',verify:'MODERATION',unverify:'MODERATION',verifiedrole:'MODERATION',
 logchannel:'LOGS',staff:'LOGS',history:'LOGS',promocheck:'ROBLOX',accept:'MODERATION',access:'MODERATION',autounverify:'MODERATION',inactivity:'LOGS',promoroles:'MODERATION'
})[name]||'ROBLOX';
const q=(s,p=[])=>db.query(s,p);
const guild=()=>process.env.ROBLOX_GROUP_ID;
async function verifiedRole(g){const row=(await q('SELECT verified_role_id FROM guild_settings WHERE guild_id=$1',[g])).rows[0];return '1537682842954236025';}
const icon=(key)=>emojis[key]||'';
const whitelistDenied=()=>({embeds:[new EmbedBuilder().setColor(0xffffff).setTitle((icon('lock')||'<:mono_lock:1587633673677709495>')+' NOT WHITELISTED').setDescription('> You are not authorized to access this module.')],ephemeral:false});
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
cmd('lock','Lock the current channel');
cmd('unlock','Unlock the current channel');
cmd('purge','Delete recent messages',c=>c.addIntegerOption(o=>o.setName('amount').setDescription('Number of messages to delete').setMinValue(1).setMaxValue(100).setRequired(true)));
cmd('nuke','Clone this channel and delete the original');
cmd('nukewl','Manage who can use /nuke',c=>c.addUserOption(o=>o.setName('user').setDescription('Member to grant or remove').setRequired(true)).addStringOption(o=>o.setName('action').setDescription('Grant or remove nuke access').setRequired(true).addChoices({name:'add',value:'add'},{name:'remove',value:'remove'})));
cmd('reverify','Resubmit your saved Roblox account for verification');
cmd('accountchange','Change the Roblox account saved to your Discord account',c=>c.addStringOption(o=>o.setName('roblox').setDescription('New Roblox username').setRequired(true)));
cmd('logchannel','Configure ticket logs',c=>c.addSubcommand(x=>x.setName('set').setDescription('Set ticket log channel').addChannelOption(o=>o.setName('channel').setDescription('Log channel').addChannelTypes(ChannelType.GuildText).setRequired(true))).addSubcommand(x=>x.setName('view').setDescription('Show log channel')).addSubcommand(x=>x.setName('clear').setDescription('Disable ticket logs')));
cmd('pending','Show pending verification accounts');
cmd('profile','Show a Roblox profile',c=>c.addStringOption(str));
cmd('check','Check a Roblox profile',c=>c.addStringOption(str));
cmd('rankcheck','Check Roblox group rank',c=>c.addStringOption(str));
cmd('group','Show configured group');
cmd('setgroup','Set the Roblox group for this server',c=>c.addStringOption(o=>o.setName('group').setDescription('Roblox group ID or community URL').setRequired(true)));
cmd('ticket','Manage ticket',c=>c.addSubcommand(s=>s.setName('close').setDescription('Close ticket')).addSubcommand(s=>s.setName('add').setDescription('Add member').addUserOption(userOpt)).addSubcommand(s=>s.setName('remove').setDescription('Remove member').addUserOption(userOpt)).addSubcommand(s=>s.setName('reopen').setDescription('Reopen ticket')));
cmd('blacklist','Manage blacklist',c=>c.addSubcommand(s=>s.setName('add').setDescription('Add entry').addStringOption(o=>o.setName('id').setDescription('Roblox user or group ID').setRequired(true)).addStringOption(o=>o.setName('type').setDescription('Entry type').setRequired(true).addChoices({name:'user',value:'user'},{name:'group',value:'group'})).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true))).addSubcommand(s=>s.setName('add_roblox').setDescription('Blacklist a Roblox user ID').addStringOption(o=>o.setName('id').setDescription('Roblox user ID').setRequired(true)).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true))).addSubcommand(s=>s.setName('remove').setDescription('Remove entry').addStringOption(o=>o.setName('id').setDescription('ID').setRequired(true)).addStringOption(o=>o.setName('type').setDescription('Type').setRequired(true).addChoices({name:'user',value:'user'},{name:'group',value:'group'}))).addSubcommand(s=>s.setName('list').setDescription('List entries')).addSubcommand(s=>s.setName('check').setDescription('Check Roblox username').addStringOption(str)));
cmd('verifiedrole','Configure the verification role',c=>c.addSubcommand(x=>x.setName('set').setDescription('Set verified role').addRoleOption(o=>o.setName('role').setDescription('Verified role').setRequired(true))).addSubcommand(x=>x.setName('view').setDescription('Show verified role')).addSubcommand(x=>x.setName('clear').setDescription('Clear verified role')));
cmd('verify','Mark member verified',c=>c.addUserOption(userOpt));
cmd('unverify','Remove verified role',c=>c.addUserOption(userOpt));
cmd('staff','Show staff activity');
cmd('history','Show member audit history',c=>c.addUserOption(userOpt));
cmd('rwl','Add a member to the Roblox/moderation whitelist',c=>c.addUserOption(userOpt));
cmd('founder','Add or remove a founder whitelist member',c=>c.addUserOption(userOpt).addStringOption(o=>o.setName('action').setDescription('Add or remove founder access').setRequired(false).addChoices({name:'add',value:'add'},{name:'remove',value:'remove'})));
cmd('wl','Generate a whitelist report image',c=>c.addUserOption(o=>o.setName('user').setDescription('Member to inspect').setRequired(false)));
cmd('accept','Approve a member using saved Roblox verification',c=>c.addUserOption(userOpt));
cmd('access','Manage section access',c=>c.addSubcommand(x=>x.setName('add').setDescription('Grant a section').addUserOption(userOpt).addStringOption(o=>o.setName('section').setDescription('Section').setRequired(true).addChoices({name:'Roblox',value:'ROBLOX'},{name:'Moderation',value:'MODERATION'},{name:'Tickets',value:'TICKETS'},{name:'Logs',value:'LOGS'}))).addSubcommand(x=>x.setName('remove').setDescription('Remove a section').addUserOption(userOpt).addStringOption(o=>o.setName('section').setDescription('Section').setRequired(true).addChoices({name:'Roblox',value:'ROBLOX'},{name:'Moderation',value:'MODERATION'},{name:'Tickets',value:'TICKETS'},{name:'Logs',value:'LOGS'}))).addSubcommand(x=>x.setName('list').setDescription('List access entries').addUserOption(o=>o.setName('user').setDescription('Optional member'))));
cmd('autounverify','Configure automatic removal of inactive verified roles',c=>c.addSubcommand(x=>x.setName('set').setDescription('Configure automatic unverification').addBooleanOption(o=>o.setName('enabled').setDescription('Enable it').setRequired(true)).addIntegerOption(o=>o.setName('days').setDescription('Inactive days').setMinValue(1).setMaxValue(365).setRequired(true))).addSubcommand(x=>x.setName('view').setDescription('View settings')));
cmd('inactivity','Show inactive verified members',c=>c.addIntegerOption(o=>o.setName('days').setDescription('Inactive days').setMinValue(1).setMaxValue(365)));
cmd('promocheck','Check a verified member promotion rank',c=>c.addUserOption(o=>o.setName('user').setDescription('Member (defaults to you)')));
cmd('promoroles','Configure promotion rank roles',c=>c.addSubcommand(x=>x.setName('setup').setDescription('Set promotion group').addStringOption(o=>o.setName('group').setDescription('Roblox group ID').setRequired(true))).addSubcommand(x=>x.setName('set').setDescription('Map a Roblox rank to a Discord role').addStringOption(o=>o.setName('rank').setDescription('Exact rank name').setRequired(true)).addRoleOption(o=>o.setName('role').setDescription('Discord role').setRequired(true))).addSubcommand(x=>x.setName('list').setDescription('List promotion roles')).addSubcommand(x=>x.setName('remove').setDescription('Remove a rank mapping').addStringOption(o=>o.setName('rank').setDescription('Rank name').setRequired(true))));
async function audit(i,action,target){await q('INSERT INTO audit(guild_id,actor,target,action) VALUES($1,$2,$3,$4)',[i.guildId,i.user.id,target,action]);try{const id=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;if(id)await sendLog(i.guild,id,'Management action',i.user.id,'Action: '+action+'\nTarget: '+target+'\nChannel: '+i.channelId);}catch(e){console.error('Audit delivery failed',e.message);}}
async function roblox(name){let r=await fetch('https://users.roblox.com/v1/usernames/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usernames:[name],excludeBannedUsers:false})});if(!r.ok)throw Error('Roblox lookup failed');let u=(await r.json()).data[0];if(!u)throw Error('Roblox user not found');return u;}
async function profile(g,username){const u=await roblox(username);return {roblox_id:String(u.id),username:u.name};}
async function card(p,guildId){
 let avatar='';
 try{const r=await fetch('https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds='+encodeURIComponent(p.roblox_id)+'&size=420x420&format=Png&isCircular=false');const url=(await r.json()).data?.[0]?.imageUrl;if(url){const a=await fetch(url);if(a.ok)avatar='data:image/png;base64,'+Buffer.from(await a.arrayBuffer()).toString('base64');}}catch(e){console.error('Avatar unavailable',e.message);}
 const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
 const url='https://www.roblox.com/users/'+encodeURIComponent(p.roblox_id)+'/profile';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="330" viewBox="0 0 1000 330"><rect x="3" y="3" width="994" height="324" rx="28" fill="#111111" stroke="#dddddd" stroke-width="4"/><path d="M35 37 H965" stroke="#dddddd" stroke-opacity=".35" stroke-width="2"/>'+(avatar?'<clipPath id="av"><rect x="55" y="80" width="170" height="170" rx="24"/></clipPath><image x="55" y="80" width="170" height="170" clip-path="url(#av)" xlink:href="'+avatar+'"/>':'<rect x="55" y="80" width="170" height="170" rx="24" fill="#292929"/>')+'<g font-family="DejaVu Sans, sans-serif"><text x="265" y="105" fill="#dddddd" font-size="21" font-weight="bold">XTRIGGERBOT  /  ROBLOX ACCOUNT</text><text x="265" y="165" fill="#ffffff" font-size="42" font-weight="bold">'+esc(p.username)+'</text><text x="265" y="210" fill="#aaaaaa" font-size="22">USER ID  ·  '+esc(p.roblox_id)+'</text><path d="M55 278 H945" stroke="#555555" stroke-width="2"/><text x="55" y="310" fill="#aaaaaa" font-size="17">ROBLOX PROFILE  ·  '+esc(url)+'</text></g></svg>';
 return new AttachmentBuilder(await sharp(Buffer.from(svg)).png().toBuffer(),{name:'roblox-account.png'});
}
async function groupsCard(groups){
 const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
 const shown=groups.slice(0,35), extra=Math.max(0,groups.length-shown.length);
 const row=shown.map((g,k)=>{
  const y=190+k*76, name=esc(String(g.name||'Unknown group').slice(0,52)), rank=esc(String(g.rank||'Member').slice(0,48));
  return '<rect x="42" y="'+(y-43)+'" width="916" height="62" rx="12" fill="#1b1b1b"/><text x="68" y="'+(y-5)+'" fill="#ffffff" font-size="22" font-weight="bold">'+name+'</text><text x="930" y="'+(y-5)+'" fill="#aaaaaa" font-size="18" text-anchor="end">'+rank+'</text>';
 }).join('');
 const height=Math.max(260,shown.length*76+235);
 const footer=extra?'<text x="68" y="'+(height-42)+'" fill="#999999" font-size="17">+'+extra+' more memberships not shown</text>':'<text x="68" y="'+(height-42)+'" fill="#999999" font-size="17">PUBLIC ROBLOX GROUP MEMBERSHIPS</text>';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="'+height+'" viewBox="0 0 1000 '+height+'"><rect x="3" y="3" width="994" height="'+(height-6)+'" rx="26" fill="#111111" stroke="#dddddd" stroke-width="4"/><text x="48" y="68" fill="#dddddd" font-size="20" font-family="DejaVu Sans" font-weight="bold">XTRIGGERBOT  /  GROUP MEMBERSHIPS</text><text x="48" y="125" fill="#ffffff" font-size="34" font-family="DejaVu Sans" font-weight="bold">'+groups.length+' GROUPS FOUND</text><path d="M42 148 H958" stroke="#555555" stroke-width="2"/><g font-family="DejaVu Sans">'+row+'</g>'+footer+'</svg>';
 return new AttachmentBuilder(await sharp(Buffer.from(svg)).png().toBuffer(),{name:'roblox-groups.png'});
}
async function show(i,u,account=null){
 const p=account?{roblox_id:String(account.id),username:account.name}:await profile(i.guildId,i.options.getString('roblox'));
 if(!p)return {content:'Roblox profile unavailable.'};
 const url='https://www.roblox.com/users/'+encodeURIComponent(p.roblox_id)+'/profile';
 const file=await card(p,i.guildId);
 let memberships=[];
 try{memberships=await getGroups(p.roblox_id);}catch(e){console.error('Roblox group lookup failed',e.message);}
 const groupFile=await groupsCard(memberships);
 const accountEmbed=embed('Roblox account','> **'+p.username+'**\n> User ID: '+p.roblox_id+'\n> [Open Roblox profile]('+url+')')
  .setURL(url).setImage('attachment://roblox-account.png');
 const groupsEmbed=embed('Group memberships','> Public Roblox group memberships for **'+p.username+'**.').setImage('attachment://roblox-groups.png');
 return {files:[file,groupFile],embeds:[accountEmbed,groupsEmbed]};
}
async function ticketLog(i,action,ch,owner,files=[]){
 const id=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;
 if(!id)return;
 await sendLog(i.guild,id,'Ticket '+action,i.user.id,'Channel: '+ch.name+' ('+ch.id+')\nMember: <@'+owner+'> ('+owner+')',files);
}
async function commandLog(i){
 try{const id=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;
 if(id)await sendLog(i.guild,id,'Command used',i.user.id,'/'+i.commandName+(i.options.getSubcommand(false)?' '+i.options.getSubcommand(false):'')+'\nChannel: '+i.channelId);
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
async function ticket(i,account){let existing=i.guild.channels.cache.find(c=>c.topic==='revival:'+i.user.id);if(existing){const update=await show(i,i.user,account);update.embeds[0].setDescription('> Updated Roblox account submitted for staff review.');await existing.send({...update,allowedMentions:{parse:[]}});return i.editReply({content:'Updated Roblox account details sent to your open ticket: '+existing});}let ch=await i.guild.channels.create({name:'ticket-'+i.user.username.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,60),type:ChannelType.GuildText,parent:process.env.TICKET_CATEGORY_ID||'1568041885472129074',topic:'revival:'+i.user.id,permissionOverwrites:[{id:i.guild.id,deny:[PermissionFlagsBits.ViewChannel]},{id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},{id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ManageChannels]},...(process.env.STAFF_ROLE_ID?[{id:process.env.STAFF_ROLE_ID,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}]:[])]});await i.editReply({content:'Ticket opened: '+ch});let p=await show(i,i.user,account);delete p._chunks;await ch.send({...p,allowedMentions:{parse:[]}});
 const url='https://www.roblox.com/communities/579280638/1200';
 await ch.send({content:'**Roblox group**\n'+url+'\nPlease request to join the group, then click the button below to notify staff.',components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel('I requested to join').setStyle(ButtonStyle.Secondary).setCustomId('group_requested'),new ButtonBuilder().setLabel('Open group').setStyle(ButtonStyle.Link).setURL(url))]});await ch.send({embeds:[embed('Verification review','> Staff only — review server access.')],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('review:server:yes').setLabel('Let in server').setEmoji(emojis.success?{id:emojis.success.match(/:(\d+)>/)?.[1]}:'✅').setStyle(ButtonStyle.Secondary),new ButtonBuilder().setCustomId('review:server:no').setLabel('Deny server').setEmoji(emojis.error?{id:emojis.error.match(/:(\d+)>/)?.[1]}:'❌').setStyle(ButtonStyle.Secondary))]});await ticketLog(i,'opened',ch,i.user.id);}
client.once('ready',async()=>{try{await q('CREATE TABLE IF NOT EXISTS user_whitelists(guild_id text NOT NULL,user_id text NOT NULL,section text NOT NULL,added_by text NOT NULL,created_at timestamptz DEFAULT now(),PRIMARY KEY(guild_id,user_id,section)); CREATE TABLE IF NOT EXISTS nuke_whitelist(guild_id text NOT NULL,user_id text NOT NULL,added_by text NOT NULL,created_at timestamptz DEFAULT now(),PRIMARY KEY(guild_id,user_id)); CREATE TABLE IF NOT EXISTS blacklist(guild_id text,id text,type text,reason text,PRIMARY KEY(guild_id,id,type)); CREATE TABLE IF NOT EXISTS audit(id bigserial PRIMARY KEY,guild_id text,actor text,target text,action text,created timestamptz DEFAULT now()); CREATE TABLE IF NOT EXISTS verified_accounts(guild_id text NOT NULL,discord_user_id text NOT NULL,roblox_user_id text NOT NULL,roblox_username text NOT NULL,status text NOT NULL DEFAULT \'pending\',submitted_at timestamptz NOT NULL DEFAULT now(),verified_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(guild_id,discord_user_id)); CREATE INDEX IF NOT EXISTS verified_accounts_roblox_idx ON verified_accounts(guild_id,roblox_user_id); CREATE TABLE IF NOT EXISTS rival_crews(guild_id text NOT NULL,group_id text NOT NULL,added_by text NOT NULL,created_at timestamptz DEFAULT now(),PRIMARY KEY(guild_id,group_id)); CREATE TABLE IF NOT EXISTS scan_results(id bigserial PRIMARY KEY,guild_id text NOT NULL,discord_user_id text NOT NULL,roblox_user_id text NOT NULL,roblox_username text NOT NULL,group_id text NOT NULL,group_name text NOT NULL,scanned_at timestamptz NOT NULL DEFAULT now()); CREATE TABLE IF NOT EXISTS member_activity(guild_id text NOT NULL,user_id text NOT NULL,last_activity_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(guild_id,user_id)); CREATE TABLE IF NOT EXISTS autounverify_settings(guild_id text PRIMARY KEY,enabled boolean NOT NULL DEFAULT false,inactive_days integer NOT NULL DEFAULT 30); CREATE TABLE IF NOT EXISTS promotion_roles(guild_id text NOT NULL,rank_name text NOT NULL,role_id text NOT NULL,created_by text NOT NULL,created_at timestamptz DEFAULT now(),PRIMARY KEY(guild_id,rank_name)); CREATE TABLE IF NOT EXISTS verification_history(id bigserial PRIMARY KEY,guild_id text NOT NULL,discord_user_id text NOT NULL,roblox_user_id text NOT NULL,roblox_username text NOT NULL,event text NOT NULL,actor_discord_user_id text,created_at timestamptz NOT NULL DEFAULT now())');await q('CREATE TABLE IF NOT EXISTS guild_settings(guild_id text PRIMARY KEY, ticket_log_channel_id text); ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS roblox_group_id text; ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS verified_role_id text');try{emojis=await syncEmojis(client,sharp);client.revivalIcons=emojis;}catch(e){console.error('Emoji sync failed',e.message);}await client.application.commands.set(commands);console.log('Ready',client.user.tag);}catch(e){console.error(e);}});
client.on('interactionCreate',async i=>{try{if(!i.guild)return;if(i.isButton()){if(i.customId.startsWith('nuke_cancel:')){const owner=i.customId.split(':')[1];if(i.user.id!==owner)return i.reply({content:'Only the command user can cancel this.',ephemeral:true});return i.update({content:'Nuke cancelled.',components:[]});}if(i.customId.startsWith('nuke_confirm:')){const [,channelId,owner]=i.customId.split(':');if(i.user.id!==owner)return i.reply({content:'Only the command user can confirm this.',ephemeral:true});const founder=await isFounder(i);const nukeAccess=founder||(await q('SELECT 1 FROM nuke_whitelist WHERE guild_id=$1 AND user_id=$2',[i.guildId,i.user.id])).rows[0];if(!nukeAccess)return i.reply(whitelistDenied());if(!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels))return i.reply({content:'Manage Channels permission required.',ephemeral:true});const old=await i.guild.channels.fetch(channelId).catch(()=>null);if(!old||old.id!==i.channelId)return i.reply({content:'Original channel could not be found.',ephemeral:true});await i.deferUpdate();const copy=await old.clone({reason:'Channel nuked by '+i.user.tag});await copy.setPosition(old.position).catch(()=>{});await audit(i,'nuke channel '+old.name,old.id);await old.delete('Channel replaced by cloned channel at '+copy.id);return i.editReply({content:'Channel replaced: '+copy,components:[]});}if(i.customId.startsWith('review:')){if(!await hasWhitelist(i,'MODERATION'))return i.reply({content:'RWL or founder whitelist required to approve or deny tickets.',ephemeral:true});const ch=i.channel;if(!ch?.topic?.startsWith('revival:')||ch.topic.startsWith('revival:closed:'))return i.reply({content:'Open ticket required.',ephemeral:true});await i.deferReply({ephemeral:true});const [,kind,decision]=i.customId.split(':');if(kind!=='server'||!['yes','no'].includes(decision))return i.editReply('This review action is no longer available.');const owner=ch.topic.split(':')[1];const m=await i.guild.members.fetch(owner);if(decision==='no'){if(!m.kickable)return i.editReply('Bot cannot kick this member. Check role hierarchy and permissions.');const saved=(await q('SELECT roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,owner])).rows[0];await m.kick('Ticket review: '+kind+' denied');if(saved){await q('UPDATE verified_accounts SET status=\'denied\',updated_at=now() WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,owner]);await q('INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,\'denied\',$5)',[i.guildId,owner,saved.roblox_user_id,saved.roblox_username,i.user.id]);}}else if(kind==='server'){const role=await verifiedRole(i.guildId);const removeRole=await i.guild.roles.fetch('1568056828539961484').catch(()=>null);if(!removeRole)return i.editReply('Could not find role 1568056828539961484 in this server. The member was not approved.');const botMember=await i.guild.members.fetchMe();if(removeRole.position>=botMember.roles.highest.position)return i.editReply('Cannot remove role 1568056828539961484: move the bot role above it in Server Settings > Roles.');await m.roles.remove(removeRole,'Removed after server approval');await m.fetch(true);if(m.roles.cache.has(removeRole.id))return i.editReply('The member still has role 1568056828539961484. Check the bot role hierarchy and Manage Roles permission.');await m.roles.add(role);const saved=(await q('SELECT roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,owner])).rows[0];if(saved){await q("UPDATE verified_accounts SET status='verified',verified_at=now(),updated_at=now() WHERE guild_id=$1 AND discord_user_id=$2",[i.guildId,owner]);await q("INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,'approved',$5)",[i.guildId,owner,saved.roblox_user_id,saved.roblox_username,i.user.id]);}}await audit(i,'review '+kind+' '+decision,owner);await ch.send({embeds:[embed('Review updated','> '+kind+' — '+(decision==='yes'?'approved':'denied')+'\n> Member: <@'+owner+'>\n> Staff: <@'+i.user.id+'>'+(decision==='yes'?'\n> Ticket will close in 30 seconds.':''))],allowedMentions:{parse:[]}});if(decision==='yes'){setTimeout(async()=>{try{if(!ch.deleted){const logId=(await q('SELECT ticket_log_channel_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.ticket_log_channel_id;if(logId&&logId!==ch.id){const file=await transcript(ch);await ticketLog(i,'transcript',ch,owner,[file]);}await audit(i,'ticket auto-closed 30 seconds after approval',owner);await ch.delete('Verification approved; ticket auto-closed after 30 seconds.');}}catch(e){console.error('Approved ticket auto-close failed',e.message);}},30000);}return i.editReply(kind+' review recorded.'+(decision==='yes'?' Ticket closes in 30 seconds.':''));}if(i.customId==='open_ticket'){const modal=new ModalBuilder().setCustomId('ticket_profile').setTitle('Open verification ticket').addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('roblox').setLabel('Roblox username').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20)));return await i.showModal(modal);}if(i.customId==='group_requested'){const ch=i.channel;if(!ch?.topic?.startsWith('revival:')||ch.topic.startsWith('revival:closed:'))return i.reply({content:'This button only works in an open ticket.',ephemeral:true});const owner=ch.topic.split(':')[1];if(i.user.id!==owner)return i.reply({content:'Only the person who opened this ticket can confirm the group request.',ephemeral:true});await i.update({content:'Request confirmation sent.',components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('group_requested_done').setLabel('Group request confirmed').setStyle(ButtonStyle.Secondary).setDisabled(true))]});await ch.send({content:'<@1456824205545967713> — '+i.user+' has requested to join the Roblox group.',allowedMentions:{users:['1456824205545967713']}});return;}if(i.customId==='group_requested_done')return i.reply({content:'Your group request has already been confirmed.',ephemeral:true});}
if(i.isModalSubmit()&&i.customId==='ticket_profile'){await i.deferReply({ephemeral:true});let account=await roblox(i.fields.getTextInputValue('roblox').trim());await q('INSERT INTO verified_accounts(guild_id,discord_user_id,roblox_user_id,roblox_username,status,submitted_at,verified_at,updated_at) VALUES($1,$2,$3,$4,\'pending\',now(),NULL,now()) ON CONFLICT(guild_id,discord_user_id) DO UPDATE SET roblox_user_id=EXCLUDED.roblox_user_id,roblox_username=EXCLUDED.roblox_username,status=\'pending\',submitted_at=now(),verified_at=NULL,updated_at=now()',[i.guildId,i.user.id,String(account.id),account.name]);await q('INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,\'submitted\',$2)',[i.guildId,i.user.id,String(account.id),account.name]);return await ticket(i,account);}if(!i.isChatInputCommand())return;await q('INSERT INTO member_activity(guild_id,user_id,last_activity_at) VALUES($1,$2,now()) ON CONFLICT(guild_id,user_id) DO UPDATE SET last_activity_at=now()',[i.guildId,i.user.id]);let n=i.commandName;if(!await isFounder(i)&&!['rwl','founder','wl','nukewl'].includes(n)&&n!=='nuke'&&!await hasWhitelist(i,commandSection(n)))return i.reply(whitelistDenied());await i.deferReply({ephemeral:true});let u=i.options.getUser('user'),sub=i.options.getSubcommand(false);await commandLog(i);


if(n==='lock'||n==='unlock'){
 if(!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels))return i.editReply('Manage Channels permission required.');
 await i.channel.permissionOverwrites.edit(i.guildId,{SendMessages:n==='lock'?false:null,SendMessagesInThreads:n==='lock'?false:null});
 await audit(i,n+' channel',i.channelId);
 return i.editReply(n==='lock'?'Channel locked.':'Channel unlocked.');
}
if(n==='purge'){
 if(!i.memberPermissions?.has(PermissionFlagsBits.ManageMessages))return i.editReply('Manage Messages permission required.');
 const amount=i.options.getInteger('amount'),deleted=await i.channel.bulkDelete(amount,true);
 await audit(i,'purge '+deleted.size+' messages',i.channelId);
 return i.editReply('Deleted '+deleted.size+' messages. Messages older than 14 days are skipped by Discord.');
}
if(n==='nukewl'){
 if(!await isFounder(i))return i.editReply('Founder whitelist required to manage nuke access.');
 const target=i.options.getUser('user'),action=i.options.getString('action');
 if(action==='add'){
  await q('INSERT INTO nuke_whitelist(guild_id,user_id,added_by) VALUES($1,$2,$3) ON CONFLICT(guild_id,user_id) DO UPDATE SET added_by=EXCLUDED.added_by,created_at=now()',[i.guildId,target.id,i.user.id]);
  await audit(i,'Nuke whitelist granted',target.id);
  return i.editReply('Granted /nuke access to '+target+'.');
 }
 await q('DELETE FROM nuke_whitelist WHERE guild_id=$1 AND user_id=$2',[i.guildId,target.id]);
 await audit(i,'Nuke whitelist removed',target.id);
 return i.editReply('Removed /nuke access from '+target+'.');
}
if(n==='nuke'){
 const allowed=await isFounder(i)||(await q('SELECT 1 FROM nuke_whitelist WHERE guild_id=$1 AND user_id=$2',[i.guildId,i.user.id])).rows[0];
 if(!allowed)return i.editReply(whitelistDenied());
 if(!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels))return i.editReply('Manage Channels permission required.');
 return i.editReply({content:'This clones the channel settings and permissions, then deletes this channel. Message history will not be copied. Confirm?',components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('nuke_confirm:'+i.channelId+':'+i.user.id).setLabel('Confirm nuke').setStyle(ButtonStyle.Danger),new ButtonBuilder().setCustomId('nuke_cancel:'+i.user.id).setLabel('Cancel').setStyle(ButtonStyle.Secondary))]});
}
if(n==='reverify'){
 const saved=(await q('SELECT roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,i.user.id])).rows[0];
 if(!saved)return i.editReply('No saved Roblox account found. Open a verification ticket first.');
 await q("UPDATE verified_accounts SET status='pending',submitted_at=now(),verified_at=NULL,updated_at=now() WHERE guild_id=$1 AND discord_user_id=$2",[i.guildId,i.user.id]);
 await q("INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,'resubmitted',$2)",[i.guildId,i.user.id,saved.roblox_user_id,saved.roblox_username]);
 await (await i.guild.members.fetch(i.user.id)).roles.remove(await verifiedRole(i.guildId)).catch(()=>{});
 await audit(i,'reverify submitted',i.user.id);
 return await ticket(i,{id:saved.roblox_user_id,name:saved.roblox_username});
}
if(n==='accountchange'){
 const account=await roblox(i.options.getString('roblox').trim());
 const previous=(await q('SELECT roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2',[i.guildId,i.user.id])).rows[0];
 if(!previous)return i.editReply('No saved Roblox account found. Open a verification ticket first.');
 if(previous.roblox_user_id===String(account.id))return i.editReply('That Roblox account is already saved.');
 await q("UPDATE verified_accounts SET roblox_user_id=$3,roblox_username=$4,status='pending',submitted_at=now(),verified_at=NULL,updated_at=now() WHERE guild_id=$1 AND discord_user_id=$2",[i.guildId,i.user.id,String(account.id),account.name]);
 await q("INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,'account_changed',$2)",[i.guildId,i.user.id,previous.roblox_user_id,previous.roblox_username]);
 await q("INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,'account_change_submitted',$2)",[i.guildId,i.user.id,String(account.id),account.name]);
 await i.member.roles.remove(await verifiedRole(i.guildId)).catch(()=>{});
 await audit(i,'account change submitted '+previous.roblox_username+' -> '+account.name,i.user.id);
 return await ticket(i,{id:account.id,name:account.name});
}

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


if(n==='pending'){
 const rows=(await q("SELECT discord_user_id,roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND status='pending' ORDER BY submitted_at DESC",[i.guildId])).rows;
 if(!rows.length)return i.editReply({embeds:[embed('Pending verification','> No pending accounts.')]});
 const entries=[];
 for(const r of rows){
  let groups;try{groups=await getGroups(r.roblox_user_id);}catch(e){groups=null;}
  const names=groups?groups.map(g=>String(g.name||'Unknown')+' ('+String(g.rank||'Member')+')').join(', '):'Group lookup unavailable';
  const username=String(r.roblox_username).replace(/[^a-zA-Z0-9_]/g,'');
  entries.push('> Discord: <@'+r.discord_user_id+'>\n> Roblox: `'+username+'`\n> Groups: '+(names||'No public groups').slice(0,650));
 }
 const pages=[];let body='';
 for(const entry of entries){if(body && (body+'\n\n'+entry).length>3800){pages.push(body);body='';}body+=(body?'\n\n':'')+entry;}
 if(body)pages.push(body);
 await i.editReply({embeds:[embed('Pending verification · 1/'+pages.length,'> '+rows.length+' pending accounts.\n\n'+pages[0])],allowedMentions:{parse:[]}});
 for(let k=1;k<pages.length;k++)await i.followUp({embeds:[embed('Pending verification · '+(k+1)+'/'+pages.length,pages[k])],allowedMentions:{parse:[]}});
 return;
}
if(n==='accept'){const target=i.options.getUser('user');const saved=(await q("SELECT roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2 AND status IN ('pending','verified')",[i.guildId,target.id])).rows[0];if(!saved)return i.editReply('No saved Roblox verification found.');await (await i.guild.members.fetch(target.id)).roles.add(await verifiedRole(i.guildId));await q("UPDATE verified_accounts SET status='verified',verified_at=COALESCE(verified_at,now()),updated_at=now() WHERE guild_id=$1 AND discord_user_id=$2",[i.guildId,target.id]);await q("INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) VALUES($1,$2,$3,$4,'approved',$5)",[i.guildId,target.id,saved.roblox_user_id,saved.roblox_username,i.user.id]);await audit(i,'accept verification',target.id);return i.editReply('Approved '+target+' — Roblox account **'+saved.roblox_username+'**.');}
if(n==='access'){if(!await isFounder(i))return i.editReply('Founder whitelist required.');const target=i.options.getUser('user'),section=i.options.getString('section');if(sub==='add'||sub==='remove'){if(sub==='add')await q('INSERT INTO user_whitelists(guild_id,user_id,section,added_by) VALUES($1,$2,$3,$4) ON CONFLICT(guild_id,user_id,section) DO UPDATE SET added_by=EXCLUDED.added_by',[i.guildId,target.id,section,i.user.id]);else await q('DELETE FROM user_whitelists WHERE guild_id=$1 AND user_id=$2 AND section=$3',[i.guildId,target.id,section]);await audit(i,'access '+sub+' '+section,target.id);return i.editReply(sub==='add'?'Granted '+section+' to '+target+'.':'Removed '+section+' from '+target+'.');}const rows=target?(await q('SELECT section,added_by FROM user_whitelists WHERE guild_id=$1 AND user_id=$2',[i.guildId,target.id])).rows:(await q('SELECT user_id,section,added_by FROM user_whitelists WHERE guild_id=$1 ORDER BY user_id LIMIT 70',[i.guildId])).rows;return i.editReply(rows.map(r=>'<@'+(target?target.id:r.user_id)+'> — '+r.section+' (by <@'+r.added_by+'>)').join('\n').slice(0,1900)||'No access entries.');}
if(n==='autounverify'){if(sub==='set'){const enabled=i.options.getBoolean('enabled'),days=i.options.getInteger('days');await q('INSERT INTO autounverify_settings(guild_id,enabled,inactive_days) VALUES($1,$2,$3) ON CONFLICT(guild_id) DO UPDATE SET enabled=EXCLUDED.enabled,inactive_days=EXCLUDED.inactive_days',[i.guildId,enabled,days]);return i.editReply('Auto-unverify '+(enabled?'enabled':'disabled')+' after '+days+' days without tracked server activity.');}const x=(await q('SELECT enabled,inactive_days FROM autounverify_settings WHERE guild_id=$1',[i.guildId])).rows[0];return i.editReply(x?'Enabled: '+x.enabled+' | Days: '+x.inactive_days:'Not configured.');}
if(n==='inactivity'){const days=i.options.getInteger('days')||30;const rows=(await q("SELECT v.discord_user_id,v.roblox_username,a.last_activity_at FROM verified_accounts v LEFT JOIN member_activity a ON a.guild_id=v.guild_id AND a.user_id=v.discord_user_id WHERE v.guild_id=$1 AND v.status='verified' AND (a.last_activity_at IS NULL OR a.last_activity_at<now()-($2::text||' days')::interval) ORDER BY a.last_activity_at NULLS FIRST LIMIT 60",[i.guildId,days])).rows;return i.editReply(rows.map(r=>'<@'+r.discord_user_id+'> — '+r.roblox_username+' — '+(r.last_activity_at?new Date(r.last_activity_at).toISOString():'no tracked activity')).join('\n').slice(0,1900)||'No inactive verified members.');}
if(n==='promoroles'){if(sub==='setup'){const id=i.options.getString('group').match(/\d+/)?.[0];if(!id)return i.editReply('Enter a Roblox group ID.');const r=await fetch('https://groups.roblox.com/v1/groups/'+id);if(!r.ok)return i.editReply('Group not found.');const g=await r.json();await q('INSERT INTO guild_settings(guild_id,roblox_group_id) VALUES($1,$2) ON CONFLICT(guild_id) DO UPDATE SET roblox_group_id=EXCLUDED.roblox_group_id',[i.guildId,id]);return i.editReply('Promotion group set to **'+g.name+'**.');}if(sub==='set'){const rank=i.options.getString('rank'),role=i.options.getRole('role');await q('INSERT INTO promotion_roles(guild_id,rank_name,role_id,created_by) VALUES($1,$2,$3,$4) ON CONFLICT(guild_id,rank_name) DO UPDATE SET role_id=EXCLUDED.role_id,created_by=EXCLUDED.created_by',[i.guildId,rank,role.id,i.user.id]);return i.editReply('Mapped **'+rank+'** to '+role+'.');}if(sub==='remove'){await q('DELETE FROM promotion_roles WHERE guild_id=$1 AND rank_name=$2',[i.guildId,i.options.getString('rank')]);return i.editReply('Mapping removed.');}const rows=(await q('SELECT rank_name,role_id FROM promotion_roles WHERE guild_id=$1',[i.guildId])).rows;return i.editReply(rows.map(r=>'**'+r.rank_name+'** → <@&'+r.role_id+'>').join('\n').slice(0,1900)||'No mappings.');}
if(n==='promocheck'){const target=i.options.getUser('user')||i.user;const a=(await q("SELECT roblox_user_id,roblox_username FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2 AND status='verified'",[i.guildId,target.id])).rows[0];if(!a)return i.editReply('No verified Roblox account saved for '+target+'.');const gid=(await q('SELECT roblox_group_id FROM guild_settings WHERE guild_id=$1',[i.guildId])).rows[0]?.roblox_group_id;if(!gid)return i.editReply('Run promoroles setup first.');const gs=await getGroups(a.roblox_user_id),g=gs.find(x=>String(x.id)===String(gid));if(!g)return i.editReply('Account is not in the configured promotion group.');const m=(await q('SELECT role_id FROM promotion_roles WHERE guild_id=$1 AND lower(rank_name)=lower($2)',[i.guildId,g.rank])).rows[0];return i.editReply('**'+a.roblox_username+'** — rank: **'+g.rank+'** — '+(m?'<@&'+m.role_id+'>':'no role mapped'));}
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
if(n==='blacklist'){if(sub==='add'||sub==='add_roblox'){const id=i.options.getString('id'),type=sub==='add_roblox'?'user':i.options.getString('type');await q('INSERT INTO blacklist VALUES($1,$2,$3,$4) ON CONFLICT(guild_id,id,type) DO UPDATE SET reason=EXCLUDED.reason',[i.guildId,id,type,i.options.getString('reason')]);await audit(i,'blacklist add',id);return i.editReply('Added.');}if(sub==='remove'){await q('DELETE FROM blacklist WHERE guild_id=$1 AND id=$2 AND type=$3',[i.guildId,i.options.getString('id'),i.options.getString('type')]);await audit(i,'blacklist remove',i.options.getString('id'));return i.editReply('Removed.');}let rows=(await q('SELECT * FROM blacklist WHERE guild_id=$1',[i.guildId])).rows;if(sub==='check'){let p=await profile(i.guildId,u);if(!p)return i.editReply('Profile unavailable.');rows=rows.filter(x=>x.type==='user'?x.id===p.roblox_id:p.groups.some(g=>String(g.id)===x.id));}return i.editReply(rows.map(x=>x.type+' '+x.id+' — '+x.reason).join('\n').slice(0,1900)||'No matches.');}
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
client.on('messageCreate',async m=>{
 if(!m.guild||m.author.bot)return;
 const match=m.content.trim().match(/^-roblox\s+(.+)$/i);
 if(match){
  try{
   const account=await roblox(match[1].trim()),url='https://www.roblox.com/users/'+account.id+'/profile';
   let avatar=null;try{const t=await fetch('https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds='+account.id+'&size=420x420&format=Png&isCircular=false');avatar=(await t.json()).data?.[0]?.imageUrl||null;}catch{}
   const e=new EmbedBuilder().setColor(0xeeeeee).setTitle('Roblox account').setURL(url).setDescription('> **'+account.name+'**\n> User ID: `'+account.id+'`\n> [Open Roblox profile]('+url+')');
   if(avatar)e.setThumbnail(avatar);
   await m.reply({embeds:[e],allowedMentions:{repliedUser:false}});
  }catch{await m.reply({content:'Roblox user not found or Roblox is unavailable.',allowedMentions:{repliedUser:false}});}
 }
 try{await q('INSERT INTO member_activity(guild_id,user_id,last_activity_at) VALUES($1,$2,now()) ON CONFLICT(guild_id,user_id) DO UPDATE SET last_activity_at=now()',[m.guild.id,m.author.id]);}catch(e){console.error('Activity tracking failed',e.message);}
});
setInterval(async()=>{try{const cfgs=(await q('SELECT guild_id,inactive_days FROM autounverify_settings WHERE enabled=true')).rows;for(const cfg of cfgs){const cutoff=new Date(Date.now()-cfg.inactive_days*86400000);const old=(await q("SELECT v.discord_user_id FROM verified_accounts v LEFT JOIN member_activity a ON a.guild_id=v.guild_id AND a.user_id=v.discord_user_id WHERE v.guild_id=$1 AND v.status='verified' AND a.last_activity_at IS NOT NULL AND a.last_activity_at<$2",[cfg.guild_id,cutoff])).rows;const g=await client.guilds.fetch(cfg.guild_id).catch(()=>null);if(!g)continue;const role=await verifiedRole(cfg.guild_id);for(const r of old){const m=await g.members.fetch(r.discord_user_id).catch(()=>null);if(m?.roles.cache.has(role)){await m.roles.remove(role,'Automatic unverification after configured inactivity').catch(()=>{});await q("UPDATE verified_accounts SET status='inactive',updated_at=now() WHERE guild_id=$1 AND discord_user_id=$2",[cfg.guild_id,r.discord_user_id]);await q("INSERT INTO verification_history(guild_id,discord_user_id,roblox_user_id,roblox_username,event,actor_discord_user_id) SELECT guild_id,discord_user_id,roblox_user_id,roblox_username,'auto_unverified','SYSTEM' FROM verified_accounts WHERE guild_id=$1 AND discord_user_id=$2",[cfg.guild_id,r.discord_user_id]);}}}}catch(e){console.error('Auto-unverify failed',e.message);}},21600000);
client.login(process.env.DISCORD_TOKEN);
