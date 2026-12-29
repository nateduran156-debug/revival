const {Client,GatewayIntentBits,REST,Routes,SlashCommandBuilder,EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,ChannelType,PermissionFlagsBits,AttachmentBuilder}=require('discord.js');
const {Pool}=require('pg');
const sharp=require('sharp');
const {syncEmojis}=require('./emoji-uploader');
const {getGroups,groupLines}=require('./roblox-groups');
const client=new Client({intents:[GatewayIntentBits.Guilds]});
if(!process.env.DISCORD_TOKEN||!process.env.DATABASE_URL) throw Error('Set DISCORD_TOKEN and DATABASE_URL');
const db=new Pool({connectionString:process.env.DATABASE_URL});
let emojis={};
const staff=i=>i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)||(process.env.STAFF_ROLE_ID&&i.member?.roles?.cache?.has(process.env.STAFF_ROLE_ID));
const q=(s,p=[])=>db.query(s,p);
const guild=()=>process.env.ROBLOX_GROUP_ID;
const icon=(key)=>emojis[key]||'';
const embed=(title,desc)=>new EmbedBuilder().setColor(0x9b59ef).setTitle(title).setDescription(desc||'—');
const userOpt=o=>o.setName('user').setDescription('Discord member').setRequired(true);
const str=(o)=>o.setName('roblox').setDescription('Roblox username').setRequired(true);
const commands=[];
function cmd(name,desc,opts){let c=new SlashCommandBuilder().setName(name).setDescription(desc);if(opts) opts(c);commands.push(c.toJSON());}
cmd('ticketpanel','Post the ticket panel');
cmd('ticketclose','Close the current ticket');
cmd('link','Link a Roblox username',c=>c.addUserOption(userOpt).addStringOption(str));
cmd('unlink','Remove a link',c=>c.addUserOption(userOpt));
cmd('profile','Show linked Roblox profile',c=>c.addUserOption(userOpt));
cmd('check','Check a member',c=>c.addUserOption(userOpt));
cmd('rankcheck','Check group rank',c=>c.addUserOption(userOpt));
cmd('group','Show configured group');
cmd('members','List linked members');
cmd('ticket','Manage ticket',c=>c.addSubcommand(s=>s.setName('close').setDescription('Close ticket')).addSubcommand(s=>s.setName('add').setDescription('Add member').addUserOption(userOpt)).addSubcommand(s=>s.setName('remove').setDescription('Remove member').addUserOption(userOpt)).addSubcommand(s=>s.setName('reopen').setDescription('Reopen ticket')));
cmd('blacklist','Manage blacklist',c=>c.addSubcommand(s=>s.setName('add').setDescription('Add entry').addStringOption(o=>o.setName('id').setDescription('Roblox user or group ID').setRequired(true)).addStringOption(o=>o.setName('type').setDescription('Entry type').setRequired(true).addChoices({name:'user',value:'user'},{name:'group',value:'group'})).addStringOption(o=>o.setName('reason').setDescription('Reason').setRequired(true))).addSubcommand(s=>s.setName('remove').setDescription('Remove entry').addStringOption(o=>o.setName('id').setDescription('ID').setRequired(true)).addStringOption(o=>o.setName('type').setDescription('Type').setRequired(true).addChoices({name:'user',value:'user'},{name:'group',value:'group'}))).addSubcommand(s=>s.setName('list').setDescription('List entries')).addSubcommand(s=>s.setName('check').setDescription('Check member').addUserOption(userOpt)));
cmd('verify','Mark member verified',c=>c.addUserOption(userOpt));
cmd('unverify','Remove verified role',c=>c.addUserOption(userOpt));
cmd('staff','Show staff activity');
cmd('history','Show member audit history',c=>c.addUserOption(userOpt));
async function audit(i,action,target){await q('INSERT INTO audit(guild_id,actor,target,action) VALUES($1,$2,$3,$4)',[i.guildId,i.user.id,target,action]);}
async function roblox(name){let r=await fetch('https://users.roblox.com/v1/usernames/users',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usernames:[name],excludeBannedUsers:false})});if(!r.ok)throw Error('Roblox lookup failed');let u=(await r.json()).data[0];if(!u)throw Error('Roblox user not found');return u;}
async function linked(g,u){return (await q('SELECT * FROM links WHERE guild_id=$1 AND discord_id=$2',[g,u])).rows[0];}
async function profile(g,u){let l=await linked(g,u);if(!l)return null;let groups=await getGroups(l.roblox_id);return {...l,groups};}
async function card(p){
 const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
 const name=esc(p.username), rank=esc(p.groups.find(g=>String(g.id)===String(guild()))?.rank||'Not in group');
 let avatar='';
 try {
  const r=await fetch('https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds='+p.roblox_id+'&size=150x150&format=Png&isCircular=false');
  const url=(await r.json()).data?.[0]?.imageUrl;
  if(url){const a=await fetch(url);if(a.ok)avatar='data:image/png;base64,'+Buffer.from(await a.arrayBuffer()).toString('base64');}
 } catch(e){console.error('Avatar unavailable',e.message);}
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="320" viewBox="0 0 1000 320">
 <defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#171020"/><stop offset="1" stop-color="#09090e"/></linearGradient><linearGradient id="accent"><stop stop-color="#b45cff"/><stop offset="1" stop-color="#6d28d9"/></linearGradient><clipPath id="avatar"><rect x="36" y="58" width="190" height="190" rx="24"/></clipPath></defs>
 <rect x="2" y="2" width="996" height="316" rx="28" fill="url(#bg)" stroke="#7739b5" stroke-width="3"/>
 <rect x="18" y="40" width="6" height="240" rx="3" fill="url(#accent)"/>
 <rect x="36" y="58" width="190" height="190" rx="24" fill="#292033" stroke="#a855f7" stroke-width="3"/>
 ${avatar?'<image x="38" y="60" width="186" height="186" clip-path="url(#avatar)" href="'+avatar+'"/>':''}
 <g font-family="Noto Sans, DejaVu Sans, sans-serif">
 <text x="258" y="52" fill="#c084fc" font-size="19" font-weight="bold">REVIVAL / ROBLOX PROFILE</text>
 <text x="258" y="108" fill="#ffffff" font-size="43" font-weight="bold" textLength="${Math.min(680,Math.max(30,String(p.username).length*26))}" lengthAdjust="spacingAndGlyphs">${name}</text>
 <text x="258" y="148" fill="#b6adc2" font-size="24">User ID: ${esc(p.roblox_id)}</text>
 <path d="M258 172 H958" stroke="#41344f" stroke-width="2"/>
 <text x="258" y="208" fill="#b6adc2" font-size="19">GROUP RANK</text>
 <text x="258" y="246" fill="#e0b4ff" font-size="28" font-weight="bold" textLength="${Math.min(680,Math.max(20,String(p.groups.find(g=>String(g.id)===String(guild()))?.rank||"Not in group").length*17))}" lengthAdjust="spacingAndGlyphs">${rank}</text>
 <text x="36" y="286" fill="#c084fc" font-size="18">ROBLOX</text>
 </g></svg>`;
 return new AttachmentBuilder(await sharp(Buffer.from(svg)).png().toBuffer(),{name:'profile.png'});
}
async function show(i,u,account=null){let p=account?{roblox_id:String(account.id),username:account.name,groups:await getGroups(account.id)}:await profile(i.guildId,u.id);if(!p)return {content:'No Roblox account linked. Staff can use /link.'};let lines=groupLines(p.groups);let chunks=[];let current='';for(const line of lines){if(current.length+line.length>3300){chunks.push(current);current='';}current+=line+'\n';}if(current)chunks.push(current);return {files:[await card(p)],embeds:[embed('Roblox groups',(icon('group')+' **'+p.username+'**\n'+(chunks[0]||'No public groups found.')).trim()).setImage('attachment://profile.png')],components:chunks.length>1?[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('groups:'+p.roblox_id+':1').setLabel('Next groups').setStyle(ButtonStyle.Secondary))]:[],_chunks:chunks};}
async function ticketLog(i,action,ch,owner){
 try{let log;
 if(process.env.TICKET_LOG_CHANNEL_ID) log=await i.guild.channels.fetch(process.env.TICKET_LOG_CHANNEL_ID);
 else {
 const channels=await i.guild.channels.fetch();
 log=channels.find(c=>c?.type===ChannelType.GuildText&&c.name==='ticket-logs'&&c.topic==='Revival ticket logs');
 if(!log)log=await i.guild.channels.create({name:'ticket-logs',type:ChannelType.GuildText,topic:'Revival ticket logs',permissionOverwrites:[{id:i.guild.id,deny:[PermissionFlagsBits.ViewChannel]},{id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},...(process.env.STAFF_ROLE_ID?[{id:process.env.STAFF_ROLE_ID,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory]}]:[])]});
 }
 if(!log?.isTextBased())throw Error('Invalid log channel');
 await log.send({embeds:[embed('Ticket '+action,'Channel: '+ch.name+' ('+ch.id+')\nMember: <@'+owner+'>\nStaff: <@'+i.user.id+'>').setTimestamp()],allowedMentions:{parse:[]}});
 }catch(e){console.error('Ticket log failed',e.message);}
}
async function closeTicket(i){
 const ch=i.channel;if(!ch?.topic?.startsWith('revival:'))return i.editReply('Not a ticket.');
 const owner=ch.topic.split(':')[1];if(ch.topic.startsWith('revival:closed:'))return i.editReply('Already closed.');
 await ch.permissionOverwrites.edit(owner,{ViewChannel:false,SendMessages:false});
 await ch.setTopic('revival:closed:'+owner);
 await audit(i,'ticket close',owner);
 await ch.send({embeds:[embed('Ticket closed','Closed by <@'+i.user.id+'>. Staff can reopen this ticket.').setTimestamp()],allowedMentions:{parse:[]}});
 await ticketLog(i,'closed',ch,owner);
 return i.editReply('Ticket closed.');
}
async function ticket(i,account){let existing=i.guild.channels.cache.find(c=>c.topic==='revival:'+i.user.id);if(existing)return i.editReply({content:'Your ticket is already open: '+existing});let ch=await i.guild.channels.create({name:'ticket-'+i.user.username.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,60),type:ChannelType.GuildText,parent:process.env.TICKET_CATEGORY_ID||undefined,topic:'revival:'+i.user.id,permissionOverwrites:[{id:i.guild.id,deny:[PermissionFlagsBits.ViewChannel]},{id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},{id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ManageChannels]},...(process.env.STAFF_ROLE_ID?[{id:process.env.STAFF_ROLE_ID,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]}]:[])]});await i.editReply({content:'Ticket opened: '+ch});let p=await show(i,i.user,account);delete p._chunks;await ch.send({content:'Ticket opened by '+i.user+'\nRoblox profile submitted for review (not linked).',...p});await ticketLog(i,'opened',ch,i.user.id);}
client.once('ready',async()=>{try{await q('CREATE TABLE IF NOT EXISTS links(guild_id text,discord_id text,roblox_id text,username text,PRIMARY KEY(guild_id,discord_id),UNIQUE(guild_id,roblox_id)); CREATE TABLE IF NOT EXISTS blacklist(guild_id text,id text,type text,reason text,PRIMARY KEY(guild_id,id,type)); CREATE TABLE IF NOT EXISTS audit(id bigserial PRIMARY KEY,guild_id text,actor text,target text,action text,created timestamptz DEFAULT now())');try{emojis=await syncEmojis(client,sharp);}catch(e){console.error('Emoji sync failed',e.message);}await client.application.commands.set(commands);console.log('Ready',client.user.tag);}catch(e){console.error(e);}});
client.on('interactionCreate',async i=>{try{if(!i.guild)return;if(i.isButton()){if(i.customId==='open_ticket'){const modal=new ModalBuilder().setCustomId('ticket_profile').setTitle('Open verification ticket').addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('roblox').setLabel('Roblox username').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20)));return await i.showModal(modal);}if(i.customId.startsWith('groups:')){if(!staff(i))return i.reply({content:'Staff only.',ephemeral:true});let [,uid,n]=i.customId.split(':');let p={roblox_id:uid,username:'Roblox user '+uid,groups:await getGroups(uid)};let lines=groupLines(p.groups),chunks=[],s='';for(let l of lines){if(s.length+l.length>3300){chunks.push(s);s='';}s+=l+'\n';}if(s)chunks.push(s);let k=Number(n);return i.reply({ephemeral:true,embeds:[embed('Roblox groups',(icon('group')+' **'+p.username+'**\n'+(chunks[k]||'No more groups')).trim())],components:k+1<chunks.length?[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('groups:'+uid+':'+(k+1)).setLabel('Next groups').setStyle(ButtonStyle.Secondary))]:[]});}return;}
if(i.isModalSubmit()&&i.customId==='ticket_profile'){await i.deferReply({ephemeral:true});let account=await roblox(i.fields.getTextInputValue('roblox').trim());return await ticket(i,account);}if(!i.isChatInputCommand())return;if(!staff(i))return i.reply({content:'Staff only.',ephemeral:true});await i.deferReply({ephemeral:true});let n=i.commandName,u=i.options.getUser('user'),sub=i.options.getSubcommand(false);
if(n==='ticketpanel') {await i.channel.send({embeds:[embed('Verification',icon('ticket')+' **Open a ticket to get started.**\n> Staff will review your account in a private channel.')],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('open_ticket').setLabel('Open ticket').setStyle(ButtonStyle.Primary))]});return i.editReply('Panel posted.');}
if(n==='link'){let r=await roblox(i.options.getString('roblox'));await q('INSERT INTO links(guild_id,discord_id,roblox_id,username) VALUES($1,$2,$3,$4) ON CONFLICT(guild_id,discord_id) DO UPDATE SET roblox_id=EXCLUDED.roblox_id,username=EXCLUDED.username',[i.guildId,u.id,String(r.id),r.name]);await audit(i,'link '+r.name,u.id);return i.editReply('Linked '+u+' to '+r.name);}
if(n==='unlink'){await q('DELETE FROM links WHERE guild_id=$1 AND discord_id=$2',[i.guildId,u.id]);await audit(i,'unlink',u.id);return i.editReply('Unlinked.');}
if(['profile','check','rankcheck'].includes(n)){let p=await show(i,u);delete p._chunks;return i.editReply(p);}
if(n==='ticketclose')return await closeTicket(i);
if(n==='ticket'){let ch=i.channel;if(!ch.topic?.startsWith('revival:'))return i.editReply('Not a ticket.');let id=ch.topic.split(':').at(-1);if(sub==='close')return await closeTicket(i);if(sub==='reopen'){await ch.permissionOverwrites.edit(id,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true});await ch.setTopic('revival:'+id);await audit(i,'ticket reopen',id);await ticketLog(i,'reopened',ch,id);return i.editReply('Ticket reopened.');}let t=i.options.getUser('user');await ch.permissionOverwrites.edit(t.id,{ViewChannel:sub==='add',SendMessages:sub==='add'});return i.editReply('Permissions updated.');}
if(n==='blacklist'){if(sub==='add'){await q('INSERT INTO blacklist VALUES($1,$2,$3,$4) ON CONFLICT(guild_id,id,type) DO UPDATE SET reason=EXCLUDED.reason',[i.guildId,i.options.getString('id'),i.options.getString('type'),i.options.getString('reason')]);await audit(i,'blacklist add',i.options.getString('id'));return i.editReply('Added.');}if(sub==='remove'){await q('DELETE FROM blacklist WHERE guild_id=$1 AND id=$2 AND type=$3',[i.guildId,i.options.getString('id'),i.options.getString('type')]);return i.editReply('Removed.');}let rows=(await q('SELECT * FROM blacklist WHERE guild_id=$1',[i.guildId])).rows;if(sub==='check'){let p=await profile(i.guildId,u);if(!p)return i.editReply('Not linked.');rows=rows.filter(x=>x.type==='user'?x.id===p.roblox_id:p.groups.some(g=>String(g.id)===x.id));}return i.editReply(rows.map(x=>x.type+' '+x.id+' — '+x.reason).join('\n').slice(0,1900)||'No matches.');}
if(n==='verify'||n==='unverify'){let role=process.env.VERIFIED_ROLE_ID;if(!role)return i.editReply('Set VERIFIED_ROLE_ID first.');let m=await i.guild.members.fetch(u.id);if(n==='verify'){if(!await linked(i.guildId,u.id))return i.editReply('Link account first.');await m.roles.add(role);}else await m.roles.remove(role);await audit(i,n,u.id);return i.editReply('Updated role.');}
if(n==='group'){if(!guild())return i.editReply('Set ROBLOX_GROUP_ID.');let r=await fetch('https://groups.roblox.com/v1/groups/'+guild());if(!r.ok)throw Error('Group lookup failed');let g=await r.json();return i.editReply({embeds:[embed(g.name,'[Open group](https://www.roblox.com/communities/'+g.id+')')]});}
if(n==='members'){let rows=(await q('SELECT * FROM links WHERE guild_id=$1',[i.guildId])).rows;return i.editReply(rows.map(x=>'<@'+x.discord_id+'> — '+x.username).join('\n').slice(0,1900)||'No links.');}
if(n==='history'||n==='staff'){let rows=(await q('SELECT * FROM audit WHERE guild_id=$1 AND '+(n==='history'?'target':'actor')+'=$2 ORDER BY id DESC LIMIT 20',[i.guildId,n==='history'?u.id:i.user.id])).rows;return i.editReply(rows.map(x=>x.action+' — <@'+x.actor+'>').join('\n').slice(0,1900)||'No activity.');}
}catch(e){console.error(e);try{if(i.deferred)await i.editReply('Error: '+e.message.slice(0,150));else if(!i.replied)await i.reply({content:'Unable to complete request.',ephemeral:true});}catch{}}});
client.login(process.env.DISCORD_TOKEN);
