const {AttachmentBuilder,EmbedBuilder}=require('discord.js');
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function transcript(ch){
 const messages=[];let before;
 while(true){const batch=await ch.messages.fetch({limit:100,...(before?{before}:{})});if(!batch.size)break;messages.push(...batch.values());before=batch.last().id;if(batch.size<100)break;}
 messages.reverse();
 const rows=messages.map(m=>'<article><header>'+escape(m.author.tag)+' <small>'+escape(m.createdAt.toISOString())+' · '+m.id+'</small></header><pre>'+escape(m.content||'[No text content]')+'</pre>'+m.attachments.map(a=>'<p>Attachment: '+escape(a.name)+' — '+escape(a.url)+'</p>').join('')+m.embeds.map(e=>'<p>Embed: '+escape(e.title)+' '+escape(e.description)+'</p>').join('')+'</article>').join('');
 const html='<!doctype html><meta charset="utf-8"><title>Ticket transcript</title><style>body{background:#101010;color:#eee;font:16px system-ui;max-width:900px;margin:30px auto;padding:16px}article{background:#202020;padding:14px;margin:10px 0;border-left:3px solid #eeeeee;border-radius:8px}small{color:#aaa}pre{white-space:pre-wrap;overflow-wrap:anywhere}p{overflow-wrap:anywhere}</style><h1>Ticket transcript</h1><p>'+escape(ch.name)+' · '+ch.id+' · '+messages.length+' messages</p>'+rows;
 return new AttachmentBuilder(Buffer.from(html),{name:'ticket-'+ch.id+'.html'});
}
async function sendLog(guild,channelId,action,actor,details,files=[]){
 if(!channelId)return;
 const ch=await guild.channels.fetch(channelId);if(!ch?.isTextBased()||ch.guildId!==guild.id)throw Error('Invalid log channel');
 const e=new EmbedBuilder().setColor(0xeeeeee).setTitle((guild.client.revivalIcons?.staff||'')+' '+action).setDescription(details.slice(0,4000)).addFields({name:'Actor',value:'<@'+actor+'> ('+actor+')'}).setTimestamp();
 await ch.send({embeds:[e],files,allowedMentions:{parse:[]}});
}
module.exports={transcript,sendLog};