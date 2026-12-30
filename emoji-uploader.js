// Call syncEmojis(client) after Discord login. Requires Node 18+.
const icons = {
 verification:'<path d="M24 64l25 25 55-55"/>',
 roblox:'<path d="M32 20l76 12-12 76-76-12z M55 51l-4 25 25 4 4-25z" fill-rule="evenodd" fill="#eeeeee"/>',
 discord:'<path d="M30 40q34-18 68 0l10 48-26 10-8-14H54l-8 14-26-10z"/><circle cx="49" cy="63" r="5"/><circle cx="79" cy="63" r="5"/>',
 crown:'<path d="M20 43l24 20 20-35 20 35 24-20-10 51H30z"/>',
 promotion:'<path d="M25 78l39-39 39 39 M25 99l39-39 39 39"/>',
 blacklist:'<circle cx="64" cy="64" r="38"/><path d="M37 91l54-54"/>',
 lock:'<rect x="29" y="56" width="70" height="54" rx="9"/><path d="M42 56V42a22 22 0 0144 0v14 M64 76v15'/>',
 group:'<circle cx="50" cy="43" r="16"/><path d="M20 98q0-34 30-34t30 34 M80 28q25 4 16 30 M84 70q24 4 24 28"/>',
 linked:'<path d="M50 79l-9 9a19 19 0 01-27-27l22-22a19 19 0 0127 0 M78 49l9-9a19 19 0 0127 27L92 89a19 19 0 01-27 0 M43 85l42-42"/>',
 success:'<path d="M25 64l25 25 53-53"/>',
 error:'<path d="M34 34l60 60 M94 34L34 94"/>',
 leaderboard:'<path d="M22 99V66h25v33 M47 99V34h34v65 M81 99V53h25v46"/>',
 ticket:'<path d="M20 35h88v20q-20 9 0 18v20H20V73q20-9 0-18z M72 39v12 M72 59v12 M72 79v10"/>',
 staff:'<path d="M64 20l36 14v32q0 25-36 43-36-18-36-43V34z M46 62l13 13 24-25"/>',
 rank:'<path d="M25 55l39-25 39 25 M25 75l39-25 39 25 M25 95l39-25 39 25"/>',
 inactivity:'<circle cx="64" cy="64" r="38"/><path d="M64 38v28l18 10"/>'
};
function svg(body) {
 return '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><g fill="none" stroke="#eeeeee" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">'+body+'</g></svg>';
}
async function syncEmojis(client, sharp) {
 const app = client.application;
 if (!app) throw new Error('Application not ready');
 const route = '/applications/'+app.id+'/emojis';
 const existing = await client.rest.get(route);
 const map = new Map(existing.items.map(e=>[e.name,e]));
 for (const [name, body] of Object.entries(icons)) {
  const key = 'mono_'+name;
  if (map.has(key)) continue;
  try {
   const png = await sharp(Buffer.from(svg(body))).png().toBuffer();
   const emoji = await client.rest.post(route,{body:{name:key,image:'data:image/png;base64,'+png.toString('base64')}});
   map.set(key,emoji);
  } catch (err) { console.error('Emoji upload failed:',key,err.message); }
 }
 return Object.fromEntries([...map].filter(([k])=>k.startsWith('mono_')).map(([k,e])=>[k.slice(5),'<:'+e.name+':'+e.id+'>']));
}
module.exports={syncEmojis};
