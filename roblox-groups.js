// Node 18+. Returns public group memberships; Roblox may limit visibility.
async function getGroups(userId) {
 if (!/^\d+$/.test(String(userId))) throw new Error('Invalid Roblox user ID');
 const res = await fetch('https://groups.roblox.com/v2/users/'+userId+'/groups/roles');
 if (!res.ok) throw new Error('Roblox groups lookup failed: '+res.status);
 const data = await res.json();
 return data.data.map(({group,role})=>({
  id:group.id, name:group.name, rank:role.name,
  url:'https://www.roblox.com/communities/'+group.id
 }));
}
function groupLines(groups) {
 return groups.map(g=>'['+g.name.replace(/[\[\]]/g,'')+']('+g.url+') — '+g.rank);
}
module.exports={getGroups,groupLines};
