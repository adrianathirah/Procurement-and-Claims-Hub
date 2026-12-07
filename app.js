/* ===== config ===== */
/* Settings: edit these to change categories, tabs or the storage key */
const CATS=["Office","Travel","IT","Food","Maintenance","Other"];
const TABS=[["Procurement","Procurement","cart"],["Claim","Claims","card"],["Overview","Overview","chart"]];
const KEY="pch_v1";
/* Seed settings: fill these in so every copy of the site shares the same two approvers and email service.
   Leave empty to set them from the Approver login screen instead. */
const SEED={approvers:[{name:"",email:"",pin:""},{name:"",email:"",pin:""}],mail:{service:"",template:"",key:"",siteUrl:""}};
const SORTS={
  urgent:(a,b)=>(!!b.urgent-!!a.urgent)||(b.date||"").localeCompare(a.date||"")||(b.created||0)-(a.created||0),
  old:(a,b)=>(a.date||"").localeCompare(b.date||"")||(a.created||0)-(b.created||0),
  high:(a,b)=>b.total-a.total,
  low:(a,b)=>a.total-b.total
};

/* ===== utils ===== */
/* Small helpers */
const $=i=>document.getElementById(i);
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
const fmt=n=>"RM "+Number(n||0).toLocaleString("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2});
const safeUrl=u=>/^https:\/\//i.test(u||"")?u:"";
const mkey=r=>(r.date||new Date(r.created||Date.now()).toISOString().slice(0,10)).slice(0,7);
const curMon=()=>new Date().toISOString().slice(0,7);
const doneWord=t=>t==="Claim"?"Reimbursed":"Purchased";
function dl(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
const NS="http://www.w3.org/2000/svg";
const CATICON={Office:"building",Travel:"plane",IT:"laptop",Food:"utensils",Maintenance:"hammer",Other:"tag"};
function ic(name){const s=document.createElementNS(NS,"svg");s.setAttribute("class","ic");s.setAttribute("aria-hidden","true");const u=document.createElementNS(NS,"use");u.setAttribute("href","#i-"+name);s.appendChild(u);return s}
function ib(tag,cls,icon,text){const e=el(tag,cls);if(icon)e.appendChild(ic(icon));if(text!=null)e.appendChild(document.createTextNode(text));return e}
function setBtn(id,icon,text){const b=$(id);b.textContent="";b.appendChild(ic(icon));b.appendChild(document.createTextNode(text))}
function toast(msg,kind){const t=el("div","toast"+(kind==="err"?" err":""),msg);$("toasts").appendChild(t);setTimeout(()=>t.remove(),kind==="err"?5000:2600)}

/* ===== store ===== */
/* State + storage. persist()/loadStore() are the only places that touch localStorage,
   so replacing them is all you need to plug in a real backend (see README). */
let raw=[],decs={},cmts={},budgets={},notes=[],rows=[];
let approver=null;
let col=null,dcol=null,ccol=null,bcol=null,local=true;
let isChecker=false,myId="",tab="Procurement",review=false,editId=null,rejId=null,pic="",rec="";
const sel=new Set(),openC=new Set(),drafts={};
let warned=false;
function persist(){try{localStorage.setItem(KEY,JSON.stringify({raw:raw,decs:decs,cmts:cmts,budgets:budgets,notes:notes}))}catch(e){if(!warned){warned=true;toast("Browser storage is full or blocked. Download a backup and remove some pictures.","err")}}}
function loadStore(){try{const s=JSON.parse(localStorage.getItem(KEY)||"null");if(s){raw=s.raw||[];decs=s.decs||{};cmts=s.cmts||{};budgets=s.budgets||{};notes=s.notes||[]}}catch(e){}}
function getMe(){try{let i=localStorage.getItem("pch_me");if(!i){i="u"+Math.random().toString(36).slice(2);localStorage.setItem("pch_me",i)}return i}catch(e){return"u0"}}
function recompute(){
  rows=raw.map(r=>{const d=decs[r.id]||{},qty=r.qty||1,status=d.status||"Pending",paid=!!d.paid&&status==="Approved";
    return Object.assign({},r,{qty:qty,total:qty*Number(r.price||0),cat:r.cat||"Other",status:status,reason:d.reason||"",apBy:d.ap||"",state:paid?"Done":status})});
  persist();
}
/* ---------- writes ---------- */
const fail=e=>toast("Could not save: "+(e&&e.message||e),"err");
function decide(id,status,reason,paid){
  const old=decs[id]||{},v={status:status,reason:reason||"",paid:!!paid,ap:approver?approver.name:"",at:Date.now()};
  const r=rows.find(x=>x.id===id);
  if(r&&(status!==(old.status||"Pending")||!!paid!==!!old.paid))notify("decision",r,{what:paid?doneWord(r.type):status,reason:v.reason});
  decs[id]=v;recompute();render();return Promise.resolve();
}
function del(id){
  if(local){raw=raw.filter(r=>r.id!==id);recompute();render();return}
  col.doc(id).delete().catch(fail);
}
function overMsg(r){
  const b=Number(budgets[r.cat]||0);if(!b)return"";
  const m=mkey(r),spent=rows.filter(x=>x.id!==r.id&&x.cat===r.cat&&mkey(x)===m&&(x.state==="Approved"||x.state==="Done")).reduce((a,x)=>a+x.total,0);
  return spent+r.total>b?r.cat+" budget for "+m+" would reach "+fmt(spent+r.total)+" of "+fmt(b)+".":"";
}
function approve(r){const w=overMsg(r);if(w&&!confirm(w+" Approve anyway?"))return;decide(r.id,"Approved","",false)}
function postComment(id,text){
  const c={eid:id,text:text,chk:isChecker,who:approver?approver.name:"",uid:myId,at:Date.now()};
  (cmts[id]=cmts[id]||[]).push(c);persist();
  const r=rows.find(x=>x.id===id);if(r)notify("comment",r,{text:text,chk:isChecker});
  render();
}

/* ===== list ===== */
/* Tabs, entry cards, comments, bulk actions */
/* ---------- tabs ---------- */
function drawTabs(){
  const tb=$("tabs");tb.textContent="";
  TABS.forEach(t=>{
    const b=ib("button","tab"+(tab===t[0]?" on":""),t[2],t[1]);
    if(t[0]!=="Overview"){
      const n=rows.filter(r=>r.type===t[0]).length,p=rows.filter(r=>r.type===t[0]&&r.state==="Pending").length;
      const i=el("i",p&&isChecker?"w":"",p&&isChecker?p+" to review":String(n));b.appendChild(i);
    }
    b.onclick=()=>{tab=t[0];review=false;sel.clear();render()};tb.appendChild(b);
  });
}
function render(){drawTabs();drawBell();const ov=tab==="Overview";$("lv").hidden=ov;$("ov").hidden=!ov;ov?drawOverview():drawList()}

/* ---------- list ---------- */
function drawList(){
  const mine=rows.filter(r=>r.type===tab);
  drawDesk();
  const q=$("q").value.toLowerCase(),fs=$("fs").value,fc=$("fc").value;
  let vis=mine.filter(r=>(review?r.state==="Pending":(!fs||r.state===fs))&&(!fc||r.cat===fc)&&(!q||[r.item,r.by,r.note,r.reason,r.cat].join(" ").toLowerCase().includes(q)));
  vis.sort(review?SORTS.old:(SORTS[$("so").value]||SORTS.urgent));
  const sum=s=>mine.filter(r=>!s||r.state===s).reduce((a,r)=>a+r.total,0);
  const st=$("stats");st.textContent="";
  [["Total",sum()],["Pending",sum("Pending")],["Approved (awaiting)",sum("Approved")],[doneWord(tab),sum("Done")],["Rejected",sum("Rejected")]].forEach((x,i)=>{
    const d=el("div","stat s"+i);const si=el("div","si");si.appendChild(ic(["wallet","clock","circlecheck","flag","ban"][i]));d.appendChild(si);d.appendChild(el("span",null,x[0]));d.appendChild(el("b",null,fmt(x[1])));st.appendChild(d)});
  setBtn("add","plus","Add "+(tab==="Claim"?"claim":"procurement"));
  const pend=mine.filter(r=>r.state==="Pending").length;
  const rv=$("rv");rv.textContent="Needs review ("+pend+")";rv.className="rv"+(review?" on":"");
  /* duplicates */
  const seen={},dups=new Set();
  rows.slice().sort((a,b)=>(a.created||0)-(b.created||0)).forEach(r=>{
    [ "i:"+(r.item||"").trim().toLowerCase(), r.link?"l:"+r.link.trim().toLowerCase():"" ].forEach(k=>{if(!k)return;if(seen[k]&&seen[k]!==r.id)dups.add(r.id);else seen[k]=r.id});
  });
  /* bulk bar */
  const bk=$("bulk");bk.textContent="";
  if(isChecker&&pend&&tab==="Claim"){
    bk.hidden=false;
    const all=el("button",null,"Select all pending");all.onclick=()=>{mine.filter(r=>r.state==="Pending").forEach(r=>sel.add(r.id));render()};bk.appendChild(all);
    if(sel.size){
      const ap=ib("button","p","check","Approve selected ("+sel.size+")");
      ap.onclick=()=>{if(!confirm("Approve "+sel.size+" entries?"))return;Promise.all([...sel].map(id=>decide(id,"Approved","",false))).then(()=>{sel.clear();render()})};
      bk.appendChild(ap);const cl=el("button",null,"Clear");cl.onclick=()=>{sel.clear();render()};bk.appendChild(cl);
    }
  }else bk.hidden=true;
  const L=$("list");L.textContent="";
  if(!vis.length){
    const e=el("div","empty");e.appendChild(ic("inbox"));e.appendChild(document.createTextNode(review?"Nothing waiting for review":mine.length?"No matches.":"Nothing here yet. Click the Add button to start."));
    if(!raw.length){e.appendChild(document.createElement("br"));const b=el("button",null,"Load sample data");b.style.marginTop="10px";b.onclick=loadSample;e.appendChild(b)}
    L.appendChild(e);return}
  vis.forEach(r=>{
    const it=el("div","item "+r.state+(r.urgent?" urg":""));
    if(isChecker&&r.state==="Pending"&&tab==="Claim"){const c=el("input","chk");c.type="checkbox";c.checked=sel.has(r.id);c.onchange=()=>{c.checked?sel.add(r.id):sel.delete(r.id);drawList()};it.appendChild(c)}
    let th;
    if(r.pic){th=el("img","th");th.src=r.pic;th.alt=r.item||"";th.onclick=()=>{$("big").src=r.pic;$("imgd").showModal()}}
    else{th=el("div","th");th.appendChild(ic(tab==="Claim"?"card":"package"))}
    const mid=el("div","mid");
    mid.appendChild(el("div","t",r.item));
    const meta=el("div","m");
    if(r.urgent)meta.appendChild(ib("span","badge b-urg","flame","Urgent"));
    meta.appendChild(ib("span","badge b-"+r.state,{Pending:"clock",Approved:"circlecheck",Rejected:"ban",Done:"flag"}[r.state],r.state==="Done"?doneWord(r.type):r.state==="Approved"?"Approved · awaiting "+(r.type==="Claim"?"reimbursement":"purchase"):r.state));
    meta.appendChild(ib("span","badge b-cat cat-"+r.cat,CATICON[r.cat]||"tag",r.cat));
    if(dups.has(r.id))meta.appendChild(ib("span","badge b-dup","alert","Possible duplicate"));
    mid.appendChild(meta);
    const who=el("div","who"),av=el("span","av",(r.by||"?").trim().slice(0,1).toUpperCase());
    av.style.setProperty("--h",String([...(r.by||"")].reduce((a,c)=>a+c.charCodeAt(0),0)*37%360));
    who.appendChild(av);who.appendChild(document.createTextNode([r.by,r.date].filter(Boolean).join(" · ")));mid.appendChild(who);
    if(r.type==="Procurement"&&r.stock!=null)mid.appendChild(factsBox(r));
    if(r.note){const n=ib("div","m nt","note",r.note);mid.appendChild(n)}
    if(r.state==="Rejected"&&r.reason){const w=el("div","why");w.appendChild(el("b",null,"Reason for rejection"));w.appendChild(document.createTextNode(r.reason));mid.appendChild(w)}
    if(r.apBy&&r.state!=="Pending")mid.appendChild(ib("div","m nt","shield",(r.state==="Rejected"?"Rejected":r.state==="Done"?doneWord(r.type):"Approved")+" by "+r.apBy));
    const u=safeUrl(r.link);
    if(u){const a=ib("a","link","external","Open link");a.href=u;a.target="_blank";a.rel="noopener noreferrer";mid.appendChild(a)}
    if(r.receipt){const b=ib("a","link r","receipt","Receipt");b.href="#";b.onclick=e=>{e.preventDefault();$("big").src=r.receipt;$("imgd").showModal()};mid.appendChild(b)}
    const acts=el("div","acts");
    if(isChecker){
      if(r.state==="Pending"||r.state==="Rejected"){const b=ib("button","ok","check","Approve");b.onclick=()=>openApprove(r);acts.appendChild(b)}
      if(r.state==="Pending"||r.state==="Approved"||r.state==="Done"){const b=ib("button","no","x","Reject");b.onclick=()=>openReject(r);acts.appendChild(b)}
      if(r.state==="Approved"){const b=ib("button","dn","flag","Mark "+doneWord(r.type).toLowerCase());b.onclick=()=>decide(r.id,"Approved","",true);acts.appendChild(b)}
      if(r.state==="Done"){const b=ib("button",null,"undo","Undo "+doneWord(r.type).toLowerCase());b.onclick=()=>decide(r.id,"Approved","",false);acts.appendChild(b)}
      if(r.state==="Rejected"||r.state==="Approved"){const b=ib("button",null,"undo","Pending");b.onclick=()=>decide(r.id,"Pending","",false);acts.appendChild(b)}
    }
    if(isChecker||(r.uid&&r.uid===myId&&r.state==="Pending")){
      const e=ib("button",null,"pencil","Edit");e.onclick=()=>openForm(r);acts.appendChild(e);
      const d=ib("button",null,"trash","Delete");d.onclick=()=>{if(confirm("Delete this entry?"))del(r.id)};acts.appendChild(d);
    }
    if(r.state!=="Pending"){const b=ib("button",null,"repeat","Reorder");b.onclick=()=>openForm(r,"reorder");acts.appendChild(b)}
    const list=(cmts[r.id]||[]).slice().sort((a,b)=>a.at-b.at);
    const cb=ib("button",null,"comment",String(list.length));cb.onclick=()=>{openC.has(r.id)?openC.delete(r.id):openC.add(r.id);drawList()};acts.appendChild(cb);
    mid.appendChild(acts);
    const pr=el("div","pr");pr.appendChild(el("div","price",fmt(r.total)));
    if(r.qty>1)pr.appendChild(el("div","m",r.qty+" × "+fmt(r.price)));
    it.appendChild(th);it.appendChild(mid);it.appendChild(pr);
    if(openC.has(r.id)){
      const cm=el("div","cm");
      list.forEach(c=>{const d=el("div","c"+(c.chk?" chk2":""));d.appendChild(el("small",null,(c.chk?"Approver"+(c.who?" · "+c.who:""):"Requester")+" · "+new Date(c.at).toLocaleString("en-MY",{dateStyle:"medium",timeStyle:"short"})));d.appendChild(document.createTextNode(c.text));cm.appendChild(d)});
      const row=el("div","row"),inp=document.createElement("input");inp.placeholder=isChecker?"Ask a question, e.g. any cheaper option?":"Reply…";inp.maxLength=300;inp.value=drafts[r.id]||"";
      inp.oninput=()=>{drafts[r.id]=inp.value};
      const send=el("button","p","Send");send.style.flex="none";
      const go=()=>{const t=inp.value.trim();if(!t)return;drafts[r.id]="";inp.blur();postComment(r.id,t)};
      send.onclick=go;inp.onkeydown=e=>{if(e.key==="Enter")go()};
      row.appendChild(inp);row.appendChild(send);cm.appendChild(row);it.appendChild(cm);
    }
    L.appendChild(it);
  });
}


/* ===== overview ===== */
/* Overview tab: budgets, charts, CSV export */
/* ---------- overview ---------- */
function barRows(box,pairs,money){
  box.textContent="";
  if(!pairs.length){box.appendChild(el("p","m","No approved spending yet."));return}
  const mx=Math.max.apply(null,pairs.map(p=>p[1]))||1;
  pairs.forEach(p=>{const r=el("div","hr");r.appendChild(el("span",null,p[0]));const t=el("div","tr"),f=el("div");f.style.width=Math.max(3,p[1]/mx*100)+"%";t.appendChild(f);r.appendChild(t);r.appendChild(el("span",null,fmt(p[1])));box.appendChild(r)});
}
function drawOverview(){
  const ms=new Set(raw.map(mkey));ms.add(curMon());
  const sm=$("mon"),prev=sm.dataset.init?sm.value:curMon();
  sm.textContent="";const all=el("option",null,"All months");all.value="";sm.appendChild(all);
  [...ms].sort().reverse().forEach(m=>{const o=el("option",null,m);o.value=m;sm.appendChild(o)});
  sm.value=[...ms].includes(prev)||prev===""?prev:curMon();sm.dataset.init="1";
  const m=sm.value,ap=rows.filter(r=>r.state==="Approved"||r.state==="Done"),inM=ap.filter(r=>!m||mkey(r)===m);
  /* budgets */
  const bx=$("buds");bx.textContent="";
  const act=CATS.filter(c=>Number(budgets[c]||0)>0);
  if(!m)bx.appendChild(el("p","m","Pick a month to see budget usage."));
  else if(!act.length)bx.appendChild(el("p","m",isChecker?"No budgets set. Click “Set budgets”.":"No budgets set yet."));
  else act.forEach(c=>{
    const b=Number(budgets[c]),sp=rows.filter(r=>r.cat===c&&mkey(r)===m&&(r.state==="Approved"||r.state==="Done")).reduce((a,r)=>a+r.total,0),
      pd=rows.filter(r=>r.cat===c&&mkey(r)===m&&r.state==="Pending").reduce((a,r)=>a+r.total,0),pc=sp/b;
    const w=el("div","br"),lb=el("div","lb");
    lb.appendChild(el("b",null,c));lb.appendChild(el("span",null,fmt(sp)+" of "+fmt(b)+" ("+Math.round(pc*100)+"%)"+(pc>=1?" · Over budget":pc>=.8?" · Near limit":"")+(pd?" · "+fmt(pd)+" pending":"")));
    const tr=el("div","track"),f=el("div","fill"+(pc>=1?" o":pc>=.8?" w":""));f.style.width=Math.min(100,pc*100)+"%";
    const f2=el("div","fill pd");f2.style.width=Math.min(100-Math.min(100,pc*100),pd/b*100)+"%";
    tr.appendChild(f);tr.appendChild(f2);w.appendChild(lb);w.appendChild(tr);bx.appendChild(w);
  });
  /* charts */
  const agg=(list,key)=>{const o={};list.forEach(r=>{const k=key(r)||"—";o[k]=(o[k]||0)+r.total});return Object.keys(o).map(k=>[k,o[k]])};
  const bymonth=agg(ap,mkey).sort((a,b)=>a[0]<b[0]?-1:1).slice(-6);
  barRows($("c1"),bymonth);
  barRows($("c2"),agg(inM,r=>r.cat).sort((a,b)=>b[1]-a[1]));
  barRows($("c3"),agg(inM,r=>(r.by||"").trim()).sort((a,b)=>b[1]-a[1]).slice(0,8));
}
$("mon").onchange=drawOverview;
$("exp").onclick=()=>{
  const m=$("mon").value,q=s=>'"'+String(s==null?"":s).replace(/"/g,'""')+'"';
  const list=rows.filter(r=>(r.state==="Approved"||r.state==="Done")&&(!m||mkey(r)===m)).sort((a,b)=>(a.date||"").localeCompare(b.date||""));
  if(!list.length){toast("No approved entries for that month.");return}
  const lines=[["Date","Type","Category","Item","Qty","Unit price (RM)","Total (RM)","Requested by","Status","Approved by","Purpose","Existing stock","Monthly use","Date of usage","Preferred brand","Other specs","Link","Note"].join(",")];
  list.forEach(r=>lines.push([r.date,r.type,r.cat,r.item,r.qty,Number(r.price).toFixed(2),r.total.toFixed(2),r.by,r.state==="Done"?doneWord(r.type):"Approved",r.apBy,r.purpose,r.stock,r.monthly,r.need,r.brand,r.specs,r.link,r.note].map(q).join(",")));
  dl(new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}),"approved-"+(m||"all")+".csv");
  toast("Exported "+list.length+" entries");
};

/* ---------- budgets dialog ---------- */
$("bset").onclick=()=>{const b=$("binputs");b.textContent="";
  CATS.forEach(c=>{b.appendChild(el("label",null,c));const i=document.createElement("input");i.type="number";i.min="0";i.step="1";i.id="bg_"+c;i.value=budgets[c]||"";b.appendChild(i)});
  $("bdlg").showModal()};
$("bcancel").onclick=()=>$("bdlg").close();
$("bsave").onclick=()=>{
  const v={};CATS.forEach(c=>{const n=parseFloat($("bg_"+c).value);v[c]=n>0?n:0});
  if(local){budgets=v;persist();$("bdlg").close();render();return}
  bcol.doc("main").set(v).then(()=>$("bdlg").close()).catch(fail);
};


/* ===== dialogs ===== */
/* Reject dialog and add/edit form */
/* ---------- reject dialog ---------- */
function openReject(r){rejId=r.id;$("rwho").textContent=r.item+" · "+fmt(r.total);$("r_reason").value="";$("rerr").textContent="";$("rdlg").showModal()}
$("rsave").onclick=()=>{const why=$("r_reason").value.trim();if(!why){$("rerr").textContent="Please write a reason.";return}decide(rejId,"Rejected",why,false);$("rdlg").close()};
$("rcancel").onclick=()=>$("rdlg").close();

/* ---------- entry form ---------- */
const FV=id=>$(id).value.trim();
const LS=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k)||"";localStorage.setItem(k,v)}catch(e){return""}};
function showTotal(){const n=(parseInt($("f_qty").value)||0)*(parseFloat($("f_price").value)||0);$("f_tot").textContent=n?"Total: "+fmt(n):""}
["f_qty","f_price"].forEach(i=>$(i).oninput=showTotal);
function openForm(r,mode){
  const re=mode==="reorder",keep=!!r&&!re,P=tab!=="Claim";
  editId=keep?r.id:null;pic=r?(r.pic||""):"";rec=keep?(r.receipt||""):"";
  document.querySelectorAll("#dlg .pf").forEach(e=>e.hidden=!P);
  document.querySelectorAll("#dlg .cf").forEach(e=>e.hidden=P);
  $("fhint").hidden=!P;
  $("dt").textContent=re?"Reorder: "+r.item:(keep?"Edit ":"New ")+(P?"procurement request":"claim");
  $("l_item").textContent=P?"Product Name *":"Item *";$("l_qty").textContent=P?"Order Quantity *":"Quantity *";
  $("f_item").value=r?r.item:"";$("f_qty").value=r?r.qty:1;$("f_price").value=r?r.price:"";
  $("f_stock").value=keep&&r.stock!=null?r.stock:"";$("f_month").value=r&&r.monthly!=null?r.monthly:"";
  $("f_purpose").value=r?r.purpose||"":"";$("f_use").value=keep?r.need||"":"";$("f_brand").value=r?r.brand||"":"";
  $("f_specs").value=r?r.specs||"":"";$("f_office").checked=keep&&!!r.office;
  $("f_cat").value=r?r.cat:"Office";$("f_urg").value=r&&r.urgent?"Urgent":"Normal";
  $("f_date").value=keep?(r.date||""):new Date().toISOString().slice(0,10);
  $("f_by").value=r?r.by||"":LS("pch_name");$("f_email").value=r?r.email||"":LS("pch_email");
  $("f_link").value=r?r.link||"":"";$("f_note").value=keep?r.note||"":"";
  $("f_pic").value="";$("f_rec").value="";$("err").textContent="";
  $("prev").hidden=!pic;if(pic)$("prev").src=pic;
  $("rprev").hidden=!rec;if(rec)$("rprev").src=rec;
  showTotal();$("dlg").showModal();
}
function shrink(f,max,q,cb){
  const rd=new FileReader();
  rd.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.width,im.height)),c=document.createElement("canvas");
    c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext("2d").drawImage(im,0,0,c.width,c.height);cb(c.toDataURL("image/jpeg",q))};
    im.onerror=()=>{$("err").textContent="Could not read that image."};im.src=rd.result};
  rd.readAsDataURL(f);
}
$("f_pic").onchange=function(){if(this.files[0])shrink(this.files[0],420,.65,u=>{pic=u;$("prev").src=u;$("prev").hidden=false})};
$("f_rec").onchange=function(){if(this.files[0])shrink(this.files[0],900,.6,u=>{rec=u;$("rprev").src=u;$("rprev").hidden=false})};

$("save").onclick=()=>{
  const P=tab!=="Claim",e=m=>{$("err").textContent=m};
  const item=FV("f_item"),qty=parseInt($("f_qty").value),price=parseFloat($("f_price").value),by=FV("f_by"),link=FV("f_link"),email=FV("f_email");
  const stock=parseFloat($("f_stock").value),monthly=parseFloat($("f_month").value),purpose=FV("f_purpose"),use=$("f_use").value;
  if(!item||!(qty>=1)||isNaN(price)||price<0||!by)return e((P?"Product name":"Item")+", quantity, unit price and Requested by are required.");
  if(P){
    if(isNaN(stock)||stock<0)return e("Existing stock quantity is required (type 0 if you have none).");
    if(isNaN(monthly)||monthly<0)return e("Monthly consume quantity is required.");
    if(!purpose)return e("Purpose is required.");
    if(!use)return e("Date of usage is required.");
    if(!$("f_office").checked)return e("Please confirm the purchase is for office use, not personal use.");
  }
  if(email&&!/^\S+@\S+\.\S+$/.test(email))return e("Enter a valid email address or leave it empty.");
  if(link&&!safeUrl(link))return e("Link must start with https://");
  const d={item:item,qty:qty,price:price,cat:$("f_cat").value,urgent:$("f_urg").value==="Urgent",date:$("f_date").value,by:by,email:email,link:link,note:FV("f_note"),pic:pic,receipt:P?"":rec};
  if(P)Object.assign(d,{stock:stock,monthly:monthly,purpose:purpose,need:use,brand:FV("f_brand"),specs:FV("f_specs"),office:true});
  if(JSON.stringify(d).length>235000)return e("Images are too big. Remove one and try again.");
  if(!editId){
    const k=item.toLowerCase(),lk=link.toLowerCase();
    const dup=raw.find(r=>Date.now()-new Date(r.date||r.created).getTime()<30*864e5&&((r.item||"").trim().toLowerCase()===k||(lk&&(r.link||"").trim().toLowerCase()===lk)));
    if(dup&&!confirm("Something similar was already requested: “"+dup.item+"” by "+(dup.by||"?")+" on "+(dup.date||"?")+".\nSave anyway?"))return;
  }
  LS("pch_name",by);LS("pch_email",email);
  let created=null;
  if(editId)raw=raw.map(r=>r.id===editId?Object.assign({},r,d):r);
  else{created=Object.assign({id:"l"+Date.now(),type:tab,uid:myId,created:Date.now()},d);raw.push(created)}
  recompute();$("dlg").close();render();
  if(created){const rr=rows.find(x=>x.id===created.id);if(rr)notify("new",rr);toast("Request sent to the approvers")}else toast("Saved");
};
$("cancel").onclick=()=>$("dlg").close();
$("imgx").onclick=()=>$("imgd").close();
$("add").onclick=()=>openForm(null);
$("rv").onclick=()=>{review=!review;sel.clear();render()};
["q","fs","fc","so"].forEach(i=>$(i).oninput=drawList);
CATS.forEach(c=>{[$("f_cat"),$("fc")].forEach(s=>{const o=el("option",null,c);o.value=c;s.appendChild(o)})});


/* ===== features: approvers, review, guide, notifications, email ===== */
const CHK_P=["The item is really needed (stock and monthly use checked)","It is for office use, not personal use","Purpose, quantity and date of usage are clear","The price is reasonable and budget is available"];
const CHK_C=["The receipt or proof matches the amount","The expense was for company business","The amount follows company policy"];
const APPG=["Open the Procurement or Claims tab and click Needs review. The oldest requests come first.","Read the card. The stock facts show how many months of stock exist now and after the order. A warning appears if stock is high or the order is large.","Check the purpose and the date of usage. The purchase must be for office use.","Not clear? Click the comment button and ask. The requester gets a bell notification and an email.","Click Approve, tick every item on the checklist, add an optional message and confirm. Or click Reject and write the reason.","After the item is bought or the claim is paid, click Mark purchased / reimbursed.","Use Overview to check budgets, then Export approved items for finance."];
const GUIDE=[
 {t:"Quick start",items:["Choose the Procurement tab to request items for the office, or the Claims tab to claim money you already spent.","Click Add procurement or Add claim, answer every question marked *, then Save.","Watch the status badge: Pending, then Approved, then Purchased (or Reimbursed). If a request is rejected, the reason is shown on the card.","Use the comment button on a card to answer the approver's questions."]},
 {t:"Procurement request: what each question means",items:["Product Name: exactly what you need.","Existing Stock Quantity: how many you still have now (0 if none).","Monthly Consume Quantity: how many the office normally uses in one month. The site uses it with your stock to show how many months of stock you already have.","Purpose: what it is for and which team will use it.","Order Quantity: how many you want to buy.","Date of Usage: when you need it.","Preferred Brand and Other Required Specs: optional, but they help the buyer get the right item.","Requested By: your name. Add your email to receive updates.","Tick the office-use confirmation. Personal purchases are not allowed."]},
 {t:"Claims",items:["Use Claims for money you already paid for the company.","Enter the item, amount, date and category, and attach a receipt photo.","The approver checks the receipt and amount. After payment it is marked Reimbursed."]},
 {t:"Reorder (repurchase)",items:["Open an earlier request and click Reorder to start a new one with the same details.","Update the stock, quantity and date of usage, then Save. A reorder is checked by the approver like any other request."]},
 {t:"Notifications",items:["The bell shows new updates: approvals, rejections, comments and questions.","If you typed your email on the request and the site owner has set up email, the same updates are also sent to your email."]}
];
const BTNS=[["check","Approve","Approvers only: opens the review checklist"],["x","Reject","Approvers only: asks for a reason"],["flag","Mark purchased / reimbursed","Approvers only: use after the item is bought or paid"],["undo","Pending / Undo","Approvers only: puts a decision back"],["pencil","Edit","Change your own request while it is Pending"],["trash","Delete","Remove your own request while it is Pending"],["repeat","Reorder","Copy an earlier request as a new one"],["comment","Comment (number)","Open the conversation about a request"],["external","Open link","Open the product page in a new tab"],["receipt","Receipt","View the receipt photo of a claim"],["clock","Needs review","Approvers only: show pending requests, oldest first"],["printer","Print","Print the current page"],["database","Backup / Restore","Approvers only: save or reload all data"],["download","Export","Approvers only: download approved items as CSV"],["bell","Bell","Shows your latest updates"],["contrast","Theme","Switch Auto, Light or Dark"],["lock","Approver login","Only the two approvers can log in"]];

/* ---------- need check (stock cover) ---------- */
function needFlags(r){
  const f=[];if(r.type!=="Procurement"||r.stock==null)return f;
  const m=Number(r.monthly)||0,s=Number(r.stock)||0,q=r.qty||0;
  if(m<=0){f.push(["warn","No monthly use recorded. Check why this is needed."]);return f}
  const now=s/m,after=(s+q)/m;
  f.push([now>=2?"warn":"ok","Stock now covers "+now.toFixed(1)+" month(s) of use."+(now>=2?" Is the order needed yet?":"")]);
  f.push([after>6?"warn":"ok","After this order: "+after.toFixed(1)+" month(s) of stock."+(after>6?" That is a large order.":"")]);
  return f;
}
function factsBox(r){
  const b=el("div","facts"),add=(k,v,wide)=>{if(v===""||v==null)return;const d=el("div",wide?"w":"");d.appendChild(el("small",null,k));d.appendChild(el("span",null,String(v)));b.appendChild(d)};
  add("Existing stock",r.stock);add("Monthly use",r.monthly);add("Order qty",r.qty);add("Date of usage",r.need);add("Preferred brand",r.brand);
  add("Purpose",r.purpose,1);add("Other specs",r.specs,1);
  needFlags(r).forEach(f=>{const d=el("div","flag "+f[0]);d.appendChild(ic(f[0]==="ok"?"circlecheck":"alert"));d.appendChild(document.createTextNode(f[1]));b.appendChild(d)});
  return b;
}

/* ---------- approvers, settings ---------- */
function loadAppr(){try{const s=JSON.parse(localStorage.getItem("pch_appr")||"null");if(Array.isArray(s)&&s.length===2)return s}catch(e){}return SEED.approvers}
function approvers(){return loadAppr().filter(a=>a&&a.name&&a.pin)}
function mailCfg(){let o={};try{o=JSON.parse(localStorage.getItem("pch_mail")||"{}")}catch(e){}return Object.assign({},SEED.mail,o)}
let setupFirst=false;
function openSettings(first){
  setupFirst=!!first;const A=loadAppr(),m=mailCfg();
  [0,1].forEach(i=>{const a=A[i]||{};$("a"+i+"_name").value=a.name||"";$("a"+i+"_email").value=a.email||"";$("a"+i+"_pin").value=a.pin||""});
  $("m_service").value=m.service||"";$("m_template").value=m.template||"";$("m_key").value=m.key||"";$("m_site").value=m.siteUrl||"";
  $("sdt").textContent=first?"Set up the two approvers":"Settings";$("serr").textContent="";$("sdlg").showModal();
}
function readSettings(){
  const A=[0,1].map(i=>({name:FV("a"+i+"_name"),email:FV("a"+i+"_email"),pin:$("a"+i+"_pin").value.trim()}));
  const M={service:FV("m_service"),template:FV("m_template"),key:FV("m_key"),siteUrl:FV("m_site")};
  return{A:A,M:M};
}
$("ssave").onclick=()=>{
  const x=readSettings(),A=x.A,e=m=>{$("serr").textContent=m};
  if(A.some(a=>!a.name))return e("Both approvers need a name.");
  if(A[0].name.toLowerCase()===A[1].name.toLowerCase())return e("The two approvers must be different people.");
  if(A.some(a=>a.pin.length<4))return e("Each PIN needs at least 4 characters.");
  if(A.some(a=>a.email&&!/^\S+@\S+\.\S+$/.test(a.email)))return e("Check the email addresses.");
  try{localStorage.setItem("pch_appr",JSON.stringify(A));localStorage.setItem("pch_mail",JSON.stringify(x.M))}catch(err){return e("Could not save in this browser.")}
  if(approver){const a=approvers()[approver.i];if(a)approver=Object.assign({i:approver.i},a)}
  $("sdlg").close();setRole();render();toast("Settings saved");
  if(setupFirst)openLogin();
};
$("stest").onclick=()=>{
  const x=readSettings(),to=x.A[0].email||x.A[1].email;
  if(!to)return($("serr").textContent="Type at least one approver email to send the test to.");
  $("serr").textContent="Sending…";
  sendMail(to,"Test email from Procurement & Claims Hub","If you can read this, email notifications are working.",x.M).then(ok=>{$("serr").textContent=ok?"Test email sent to "+to+". Check the inbox (and spam).":""});
};
$("scancel").onclick=()=>$("sdlg").close();
$("settings").onclick=()=>openSettings(false);

/* ---------- approver login ---------- */
function openLogin(){
  const s=$("l_who");s.textContent="";
  approvers().forEach((a,i)=>{const o=el("option",null,a.name);o.value=i;s.appendChild(o)});
  $("l_pin").value="";$("lerr").textContent="";$("ldlg").showModal();$("l_pin").focus();
}
$("lgo").onclick=()=>{
  const A=approvers(),i=+$("l_who").value,a=A[i];
  if(!a||$("l_pin").value!==a.pin){$("lerr").textContent="Wrong PIN.";return}
  approver=Object.assign({i:i},a);isChecker=true;try{sessionStorage.setItem("pch_in",String(i))}catch(e){}
  $("ldlg").close();setRole();render();toast("Welcome, "+a.name);
};
$("l_pin").onkeydown=e=>{if(e.key==="Enter")$("lgo").click()};
$("lcancel").onclick=()=>$("ldlg").close();
function logout(){approver=null;isChecker=false;try{sessionStorage.removeItem("pch_in")}catch(e){}setRole();render()}

/* ---------- approve dialog ---------- */
let apId=null;
function openApprove(r){
  apId=r.id;const sm=$("v_sum");sm.textContent="";
  sm.appendChild(el("div","t",r.item));
  sm.appendChild(el("div","m",fmt(r.total)+" ("+r.qty+" × "+fmt(r.price)+") · requested by "+r.by));
  if(r.type==="Procurement"&&r.stock!=null)sm.appendChild(factsBox(r));
  const w=overMsg(r);if(w){const d=el("div","flag warn");d.appendChild(ic("alert"));d.appendChild(document.createTextNode(w));sm.appendChild(d)}
  const box=$("v_chk");box.textContent="";
  const upd=()=>{$("vok").disabled=![...box.querySelectorAll("input")].every(x=>x.checked)};
  (r.type==="Claim"?CHK_C:CHK_P).forEach(t=>{const l=el("label","ck"),c=document.createElement("input");c.type="checkbox";c.onchange=upd;l.appendChild(c);l.appendChild(document.createTextNode(t));box.appendChild(l)});
  $("v_msg").value="";upd();$("vdlg").showModal();
}
$("vok").onclick=()=>{const m=FV("v_msg");decide(apId,"Approved","",false);if(m)postComment(apId,m);$("vdlg").close()};
$("vcancel").onclick=()=>$("vdlg").close();

/* ---------- approver desk ---------- */
let deskOpen=true;
function drawDesk(){
  const d=$("desk");d.textContent="";d.hidden=!isChecker;if(!isChecker)return;
  const n=rows.filter(r=>r.state==="Pending").length;
  const det=document.createElement("details");det.open=deskOpen;det.ontoggle=()=>{deskOpen=det.open};
  det.appendChild(ib("summary",null,"shield","Approver desk: "+n+" request"+(n===1?"":"s")+" waiting for you"));
  const ol=el("ol");APPG.forEach(t=>ol.appendChild(el("li",null,t)));det.appendChild(ol);d.appendChild(det);
}

/* ---------- notifications (bell + email) ---------- */
const readKey=()=>"pch_read_"+(isChecker?"approver":myId);
const mineNotes=()=>notes.filter(n=>isChecker?n.to==="approver":n.to===myId);
function lastRead(){try{return+localStorage.getItem(readKey())||0}catch(e){return 0}}
function drawBell(){const n=mineNotes().filter(x=>x.at>lastRead()).length,b=$("bn");b.hidden=!n;b.textContent=n>9?"9+":String(n)}
$("bell").onclick=()=>{
  const box=$("nlist");box.textContent="";const L=mineNotes().slice().reverse(),lr=lastRead();
  if(!L.length)box.appendChild(el("p","m","No updates yet."));
  L.slice(0,40).forEach(n=>{const d=el("div","nl"+(n.at>lr?" new":""));d.appendChild(el("b",null,n.text));d.appendChild(el("small",null,new Date(n.at).toLocaleString("en-MY",{dateStyle:"medium",timeStyle:"short"})));box.appendChild(d)});
  try{localStorage.setItem(readKey(),String(Date.now()))}catch(e){}
  $("ndlg").showModal();drawBell();
};
$("nclose").onclick=()=>$("ndlg").close();
function addNote(to,text,eid){notes.push({id:"n"+Date.now()+Math.random().toString(36).slice(2,5),at:Date.now(),to:to,text:text,eid:eid});if(notes.length>200)notes.shift();persist();drawBell()}
function sendMail(to,subject,message,cfg){
  const c=cfg||mailCfg();if(!c.service||!c.template||!c.key){if(cfg)toast("Fill in the EmailJS Service ID, Template ID and Public key first.","err");return Promise.resolve(false)}
  return fetch("https://api.emailjs.com/api/v1.0/email/send",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({service_id:c.service,template_id:c.template,user_id:c.key,template_params:{to_email:to,subject:subject,message:message}})})
   .then(r=>{if(!r.ok)throw new Error("email service replied "+r.status);return true})
   .catch(e=>{toast("Email not sent: "+e.message,"err");$("serr")&&($("serr").textContent="Email not sent: "+e.message);return false});
}
function notify(kind,r,x){
  x=x||{};let subj,body,toReq=false,toApp=false;
  const sum=r.item+" ("+fmt(r.total)+", requested by "+r.by+")";
  if(kind==="new"){toApp=true;subj="New "+r.type.toLowerCase()+" request: "+r.item;body="A new "+r.type.toLowerCase()+" request needs your review.\n\n"+sum+(r.purpose?"\nPurpose: "+r.purpose:"")}
  else if(kind==="decision"){toReq=true;subj="Your "+r.type.toLowerCase()+" request is "+x.what.toLowerCase()+": "+r.item;body="Your request "+sum+" is now: "+x.what+"."+(x.reason?"\nReason: "+x.reason:"")+(approver?"\nBy: "+approver.name:"")}
  else{
    if(x.chk){toReq=true;subj="Question from the approver: "+r.item;body="The approver wrote:\n\""+x.text+"\"\n\nPlease open the website and reply."}
    else{toApp=true;subj="Reply from "+r.by+": "+r.item;body=r.by+" wrote:\n\""+x.text+"\""}
  }
  const site=mailCfg().siteUrl;if(site)body+="\n\nOpen the website: "+site;
  addNote(toApp?"approver":r.uid,subj,r.id);
  const to=[];if(toReq&&r.email)to.push(r.email);if(toApp)approvers().forEach(a=>{if(a.email)to.push(a.email)});
  to.forEach(t=>sendMail(t,subj,body));
}

/* ---------- help guide ---------- */
function buildGuide(){
  const g=$("gbody");g.textContent="";
  const sec=(title,items,cls)=>{const s=el("section","gs"+(cls?" "+cls:""));s.appendChild(el("h4",null,title));const ul=el("ul");items.forEach(t=>ul.appendChild(el("li",null,t)));s.appendChild(ul);g.appendChild(s)};
  GUIDE.forEach(x=>sec(x.t,x.items));
  const bs=el("section","gs");bs.appendChild(el("h4",null,"What the buttons do"));
  const grid=el("div","bg");BTNS.forEach(b=>{const d=el("div","bi");d.appendChild(ic(b[0]));const t=el("div");t.appendChild(el("b",null,b[1]));t.appendChild(el("small",null,b[2]));d.appendChild(t);grid.appendChild(d)});
  bs.appendChild(grid);g.appendChild(bs);
  const st=el("section","gs");st.appendChild(el("h4",null,"Status meanings"));
  const sg=el("div","bg");[["clock","Pending","Waiting for an approver"],["circlecheck","Approved","Approved, waiting to be bought or paid"],["flag","Purchased / Reimbursed","Finished"],["ban","Rejected","Not approved. The reason is on the card"]].forEach(b=>{const d=el("div","bi");d.appendChild(ic(b[0]));const t=el("div");t.appendChild(el("b",null,b[1]));t.appendChild(el("small",null,b[2]));d.appendChild(t);sg.appendChild(d)});
  st.appendChild(sg);g.appendChild(st);
  if(isChecker)sec("Approver guide: how to approve",APPG,"appg");
}
$("help").onclick=()=>{buildGuide();$("gdlg").showModal()};
$("gclose").onclick=()=>$("gdlg").close();

/* ===== app ===== */
/* Startup: role, theme, login, backup, sample data, shortcuts */
function setRole(){
  document.body.classList.toggle("approver",isChecker);
  $("role").textContent=isChecker?"Approver desk · "+approver.name+": review, approve or reject requests.":"You can add requests and comments. Only the two approvers can approve (use Approver login).";
  ["bset","exp","rv","bkp","rst","settings"].forEach(i=>$(i).hidden=!isChecker);
  isChecker?setBtn("login","logout","Log out"):setBtn("login","lock","Approver login");
}
function loadSample(){
  const m=curMon(),d=n=>m+"-"+String(n).padStart(2,"0"),now=Date.now(),use=n=>{const x=new Date();x.setDate(x.getDate()+n);return x.toISOString().slice(0,10)};
  const base=(i,type,item,qty,price,cat,by,day)=>({id:"s"+i,type:type,item:item,qty:qty,price:price,cat:cat,by:by,date:d(day),urgent:false,link:"",note:"",pic:"",receipt:"",email:"",uid:myId,created:now-i*1000});
  const P=(i,item,qty,price,cat,by,day,o)=>Object.assign(base(i,"Procurement",item,qty,price,cat,by,day),{office:true},o);
  raw=[P(1,"A4 paper (box of 5 reams)",4,59.9,"Office","Aisyah",3,{stock:2,monthly:6,purpose:"Daily printing for the admin team",need:use(7),brand:"Double A",specs:"80gsm, white"}),
    P(2,"Wireless mouse",3,45,"IT","Daniel",5,{urgent:true,stock:0,monthly:1,purpose:"Replace broken mice for the design team",need:use(3),brand:"Logitech",specs:"",link:"https://example.com/mouse"}),
    P(3,"Office chair",2,320,"Office","Mei Ling",8,{stock:5,monthly:1,purpose:"Seating for new staff",need:use(30),brand:"",specs:"Ergonomic, mesh back"}),
    base(4,"Claim","Grab to client meeting",1,38.5,"Travel","Hafiz",4),base(5,"Claim","Team lunch",1,186,"Food","Aisyah",6),base(6,"Claim","Parking fees",1,24,"Travel","Daniel",9)];
  decs={s1:{status:"Approved",reason:"",paid:true,ap:"Sample approver"},s3:{status:"Rejected",reason:"Stock still covers 5 months. Please reorder later.",paid:false,ap:"Sample approver"},s4:{status:"Approved",reason:"",paid:false,ap:"Sample approver"},s5:{status:"Approved",reason:"",paid:true,ap:"Sample approver"}};
  cmts={};notes=[];recompute();render();toast("Sample data loaded");
}
const THEMES=["auto","light","dark"];let theme="auto";
function applyTheme(t){const r=document.documentElement;t==="auto"?r.removeAttribute("data-theme"):r.setAttribute("data-theme",t);setBtn("theme",({auto:"contrast",light:"sun",dark:"moon"})[t],({auto:"Auto",light:"Light",dark:"Dark"})[t])}
try{theme=localStorage.getItem("pch_theme")||"auto"}catch(e){}
applyTheme(theme);
$("theme").onclick=()=>{theme=THEMES[(THEMES.indexOf(theme)+1)%3];try{localStorage.setItem("pch_theme",theme)}catch(e){}applyTheme(theme)};
$("prt").onclick=()=>window.print();
document.addEventListener("keydown",e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||tab==="Overview")return;
  const t=e.target.tagName;if(t==="INPUT"||t==="TEXTAREA"||t==="SELECT"||document.querySelector("dialog[open]"))return;
  if(e.key==="/"){e.preventDefault();$("q").focus()}
  else if(e.key==="n"||e.key==="N"){e.preventDefault();openForm(null)}
});
loadStore();local=true;myId=getMe();
try{const ai=sessionStorage.getItem("pch_in"),a=ai!==null?approvers()[+ai]:null;if(a){approver=Object.assign({i:+ai},a);isChecker=true}}catch(e){}
recompute();setRole();render();
$("login").onclick=()=>{
  if(isChecker){logout();return}
  if(approvers().length<2){openSettings(true);return}
  openLogin();
};
$("bkp").onclick=()=>dl(new Blob([JSON.stringify({raw:raw,decs:decs,cmts:cmts,budgets:budgets,notes:notes})],{type:"application/json"}),"procurement-backup-"+new Date().toISOString().slice(0,10)+".json");
$("rst").onclick=()=>$("rstf").click();
$("rstf").onchange=function(){const f=this.files[0];if(!f)return;const rd=new FileReader();
  rd.onload=()=>{try{const x=JSON.parse(rd.result);if(!Array.isArray(x.raw))throw 0;if(!confirm("Replace all current data with this backup?"))return;
    raw=x.raw;decs=x.decs||{};cmts=x.cmts||{};budgets=x.budgets||{};notes=x.notes||[];recompute();render()}catch(e){toast("That is not a valid backup file.")}};
  rd.readAsText(f);this.value=""};
