(() => {
  const KEY="MOCKSHEETS";
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"Transactions":[],"Accounts":[],"Budgets":[],"Settings":[],"Planned":[]}');
  const persist = s => localStorage.setItem(KEY, JSON.stringify(s));
  const col = L => L.split("").reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
  const parse = r => { const [tab, a] = r.split("!"); const m = a.match(/^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/); return {tab, c1:col(m[1]), r1:(+m[2]||1)-1, c2: m[3]?col(m[3]):col(m[1]), r2: m[4]? +m[4]-1 : (m[3]? 1e6 : (m[2]? +m[2]-1 : 1e6))}; };
  const store = v => typeof v==="string" ? (v.startsWith("'") ? v.slice(1) : v) : v;
  const show = v => v===undefined||v===null ? "" : typeof v==="boolean" ? (v?"TRUE":"FALSE") : typeof v==="number" ? String(v).replace(".",",") : String(v);
  window.__calls = [];
  const tools = {
    get_values({range}){ const s=load(), p=parse(range); const g=s[p.tab]; if(!g) throw {code:"tool_error",message:"Unable to parse range"};
      const out=[]; for(let r=p.r1;r<=Math.min(p.r2,g.length-1);r++){ const row=(g[r]||[]).slice(p.c1,p.c2+1).map(show); while(row.length && row[row.length-1]==="") row.pop(); out.push(row); }
      while(out.length && !out[out.length-1].length) out.pop();
      return out.length ? {range, values:out} : {range}; },
    update_values({range, values}){ const s=load(), p=parse(range); const g=s[p.tab];
      values.forEach((row,i)=>{ const r=p.r1+i; g[r]=g[r]||[]; row.forEach((v,j)=>{ if(v!==null) g[r][p.c1+j]=store(v); }); }); persist(s); return {content:{status:"success"}}; },
    append_values({range, values}){ const s=load(), p=parse(range); const g=s[p.tab]; let r=0; while(g[r] && g[r].some(v=>v!==""&&v!=null)) r++;
      values.forEach((row,i)=>{ g[r+i]=row.map(store); }); persist(s); return {content:{updates:{updatedRange:`${p.tab}!A${r+1}:L${r+values.length}`}}}; },
    batch_clear_values({ranges}){ const s=load(); for(const range of ranges){ const p=parse(range); const g=s[p.tab]; for(let r=p.r1;r<=Math.min(p.r2,g.length-1);r++) if(g[r]) for(let c=p.c1;c<=p.c2;c++) g[r][c]=""; } persist(s); return {content:{status:"success"}}; },
  };
  window.claude = { use: async n => n==="mcp" ? { callTool: async (server, tool, input) => { window.__calls.push(tool); await new Promise(r=>setTimeout(r,15)); if(server!=="Google Sheets") throw {code:"server_not_connected"}; return {payload: JSON.parse(JSON.stringify(tools[tool](input)))}; } } : null };
})();
