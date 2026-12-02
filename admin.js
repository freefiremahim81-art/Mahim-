const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(url, options={}) {
  const r = await fetch(url,{credentials:"same-origin",headers:{"Content-Type":"application/json",...(options.headers||{})},...options});
  const data = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error || "Request failed");
  return data;
}
function notice(msg){$("notice").textContent=msg;setTimeout(()=>{$("notice").textContent=""},3500)}
function showApp(){ $("loginView").classList.add("hidden");$("appView").classList.remove("hidden");loadAll(); }
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();$("loginError").textContent="";
  try{await api("/api/admin/login",{method:"POST",body:JSON.stringify({username:$("username").value,password:$("password").value})});showApp();}
  catch(err){$("loginError").textContent=err.message;}
});
$("logoutBtn").onclick=async()=>{await api("/api/admin/logout",{method:"POST"});location.reload()};
document.querySelectorAll("nav button").forEach(b=>b.onclick=()=>{
  document.querySelectorAll("nav button").forEach(x=>x.classList.toggle("active",x===b));
  document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("hidden",x.id!==b.dataset.tab));
});
async function loadAll(){try{await api("/api/admin/me");await Promise.all([loadSummary(),loadOrders(),loadPackages(),loadCustomers()]);}catch{ $("appView").classList.add("hidden");$("loginView").classList.remove("hidden");}}
async function loadSummary(){
 const d=await api("/api/admin/summary");
 $("totalOrders").textContent=d.total_orders;$("pendingOrders").textContent=d.pending_orders;
 $("completedOrders").textContent=d.completed_orders;
 $("revenue").textContent="৳"+Number(d.revenue).toFixed(2);
}
async function loadOrders(){
 const rows=await api("/api/admin/orders");
 $("ordersList").innerHTML=`<table><thead><tr><th>ID</th><th>Player UID</th><th>Package</th><th>Amount</th><th>Payment</th><th>Txn ID</th><th>Status</th><th>Update</th></tr></thead><tbody>${rows.map(o=>`<tr>
 <td>${o.id}</td><td>${esc(o.player_uid)}</td><td>${esc(o.package_name)}</td><td>৳${Number(o.amount).toFixed(2)}</td>
 <td>${esc(o.payment_method)}</td><td>${esc(o.transaction_id||"-")}</td><td><span class="status">${esc(o.status)}</span></td>
 <td><select data-order="${o.id}"><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="completed">Completed</option></select></td>
 </tr>`).join("")}</tbody></table>`;
 rows.forEach(o=>{const s=document.querySelector(`[data-order="${o.id}"]`);s.value=o.status;s.onchange=async()=>{try{await api(`/api/admin/orders/${o.id}/status`,{method:"PATCH",body:JSON.stringify({status:s.value})});notice("Order updated");await loadSummary();}catch(e){notice(e.message);}}});
}
async function loadPackages(){
 const rows=await api("/api/admin/packages");
 $("packagesList").innerHTML=`<table><thead><tr><th>Name</th><th>Diamonds</th><th>Price</th><th>Active</th><th>Actions</th></tr></thead><tbody>${rows.map(p=>`<tr>
 <td>${esc(p.name)}</td><td>${p.diamonds}</td><td>৳${Number(p.price).toFixed(2)}</td><td>${p.active?"Yes":"No"}</td>
 <td class="actions"><button data-edit="${p.id}">Edit</button><button class="danger" data-delete="${p.id}">Delete</button></td></tr>`).join("")}</tbody></table>`;
 rows.forEach(p=>{
  document.querySelector(`[data-edit="${p.id}"]`).onclick=async()=>{
   const name=prompt("Package name",p.name);if(name===null)return;
   const diamonds=prompt("Diamond amount",p.diamonds);if(diamonds===null)return;
   const price=prompt("Price (BDT)",p.price);if(price===null)return;
   const active=confirm("Keep this package active? Click Cancel to deactivate.");
   try{await api(`/api/admin/packages/${p.id}`,{method:"PATCH",body:JSON.stringify({name,diamonds:Number(diamonds),price:Number(price),active})});notice("Package updated");loadPackages();}
   catch(e){notice(e.message);}
  };
  document.querySelector(`[data-delete="${p.id}"]`).onclick=async()=>{
   if(!confirm("Delete this package?"))return;
   try{await api(`/api/admin/packages/${p.id}`,{method:"DELETE"});notice("Package deleted");loadPackages();}
   catch(e){notice(e.message);}
  };
 });
}
$("packageForm").onsubmit=async e=>{
 e.preventDefault();
 try{await api("/api/admin/packages",{method:"POST",body:JSON.stringify({name:$("pkgName").value,diamonds:Number($("pkgDiamonds").value),price:Number($("pkgPrice").value)})});e.target.reset();notice("Package added");loadPackages();}
 catch(err){notice(err.message);}
};
async function loadCustomers(){
 const rows=await api("/api/admin/customers");
 $("customersList").innerHTML=`<table><thead><tr><th>Player UID</th><th>Player Name</th><th>Orders</th><th>Last Order</th></tr></thead><tbody>${rows.map(c=>`<tr><td>${esc(c.player_uid)}</td><td>${esc(c.player_name||"-")}</td><td>${c.order_count}</td><td>${new Date(c.last_order).toLocaleString()}</td></tr>`).join("")}</tbody></table>`;
}
api("/api/admin/me").then(showApp).catch(()=>{});
