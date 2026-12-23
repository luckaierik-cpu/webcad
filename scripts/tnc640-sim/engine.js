
/* ---------- pomocné ---------- */
const fnum=v=>{if(!isFinite(v))return '0';let s=(Math.round(v*10000)/10000).toString();return s};
const sgn=v=>(v<0?'-':'+')+fnum(Math.abs(v));
/* ---- čísla: jedno pravidlo pre celú appku ----
   Desatinná čiarka platí ako bodka (tak ju majú aj programy v príručke 34059x-17, napr. Q5 = 3,75). Appka zapisuje vždy bodku.
   1,2,3 nie je číslo a nikdy sa z neho nestane 1.2 ani 0. */
const dec=s=>s.includes(',')?s.replace(/(^|[^\d.,])(\d*),(\d+)(?![\d.,])/g,'$1$2.$3'):s;
/* rozdelí riadok na kód a poznámku; bodkočiarka v úvodzovkách nie je poznámka */
const cutCmt=l=>{let q=false;for(let i=0;i<l.length;i++){if(l[i]==='"')q=!q;else if(l[i]===';'&&!q)return[l.slice(0,i),l.slice(i)]}return[l,'']};
/* riadky, v ktorých čiarka medzi číslicami znamená číslo. Nie sú tu poznámky, nadpisy, BEGIN/END PGM, CALL PGM, SEL PATTERN, LBL ani CYCL DEF 12 (cesta), 14 (návestia) a x.0 (názov) */
const DEC_LN=/^\s*(?:(?:L|LP|LN|C|CC|CP|CR|CT|RND|CHF|FL|FLT|FC|FCT|FPOL|APPR|DEP|BLK FORM|TOOL CALL|TOOL DEF|CYCL CALL|PATTERN DEF|TRANS DATUM|PLANE)(?=\s|$)|CYCL DEF\s+(?!1[24]\.)\d+\.[1-9]|FN\s*(?:\d|1[0-3])\s*:|Q[LR]?\d+\s*=|(?:POS|ROW|PAT|FRAME|CIRC|PITCHCIRC)\d\s*\()/i;
const mapNum=(l,f)=>{const[c,m]=cutCmt(l);return c.split(/("[^"]*")/).map((x,k)=>k%2?x:f(x)).join('')+m};
const decLine=l=>l.includes(',')&&DEC_LN.test(l)?mapNum(l,dec):l;
/* zápis, ktorý nie je číslo: 1,2,3 alebo 1.2.3 alebo 12, – vráti ho, inak '' */
function badNum(block){let r='';for(const l of block.split('\n'))if(!r&&DEC_LN.test(l))mapNum(l,x=>{const m=/\d*[.,]\d*[.,][\d.,]*|\d+,(?!\d)/.exec(x);if(m&&!r&&/\d/.test(m[0]))r=m[0];return x});return r}
/* číslo z tabuľky (nástroje, body): prázdne = null, neplatné = NaN */
function numOr(v){v=dec(String(v==null?'':v).trim());if(v==='')return null;return/^[+-]?(\d+\.?\d*|\.\d+)$/.test(v)?+v:NaN}
/* hodnota poľa formulára -> {v} (normalizovaná, prázdne = '') alebo {e} (dôvod). o: int, plain (bez Q), pos (nie záporné), w (slová AUTO/FMAX…) */
function numIn(raw,o){o=o||{};let x=String(raw==null?'':raw).trim().replace(/[\u2212\u2013]/g,'-');if(x==='')return{v:''};const bad={e:'neplatné číslo „'+String(raw).trim()+'“'};x=dec(x);
  if(/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(x)){if(o.int&&!/^\+?\d+$/.test(x))return{e:'„'+String(raw).trim()+'“ – zadajte celé číslo'};if(o.pos&&+x<0)return{e:'„'+String(raw).trim()+'“ – nesmie byť záporné'};return{v:x.replace(/^([+-]?)\./,'$10.')}}
  const u=x.toUpperCase();
  if(o.w&&/^\+?[A-Z]+$/.test(u))return QWORD.test(u.replace('+',''))?{v:u.replace('+','')}:bad;
  if(/^[+-]?Q[LR]?\d+$/.test(u)||(/^[+-]?\(/.test(u)&&exprOk(u)==='')){if(o.plain)return{e:'„'+String(raw).trim()+'“ – šablóna počíta z čísel, Q-parameter sa tu použiť nedá'};return{v:u}}
  return bad}
/* syntax vzorca bez hodnôt Q: '' = v poriadku (delenie Q-parametrom, ktorý ešte nemá hodnotu, nie je chyba) */
function exprOk(x){try{evalExpr(x,{});return''}catch(e){return/delenie nulou/.test(e.message)&&/Q/i.test(x)?'':e.message}}
/* hodnota s explicitným znamienkom: "10" -> "+10", "Q5" -> "+Q5" */
function sv(v){v=dec(String(v==null?'':v).trim());if(v==='')return null;if(/^[+-]/.test(v))return v;return '+'+v}
/* hodnota parametra cyklu: číslo/Q dostane znamienko, slovo (AUTO, FMAX…) ho nemá a stojí za medzerou ako na stroji */
const QWORD=/^(AUTO|FAUTO|FMAX|MAX|FU|FZ|PREDEF)$/;// slová uvedené v príručkách cyklov 34059x-17
function qsv(v){v=String(v==null?'':v).trim();const w=v.replace(/^\+/,'').toUpperCase();return /^[A-Z]+$/.test(w)?' '+w:sv(v)}
/* istotne zlá hodnota: slovo so znamienkom (Q207=+AUTO). Desatinná čiarka chyba nie je. */
function qBad(v){v=String(v==null?'':v).trim();return/^[+-]/.test(v)&&QWORD.test(v.slice(1).toUpperCase())}

/* ---------- výrazy (Q-parametre) ---------- */
const FNS={SIN:x=>Math.sin(x*Math.PI/180),COS:x=>Math.cos(x*Math.PI/180),TAN:x=>Math.tan(x*Math.PI/180),
ASIN:x=>Math.asin(x)*180/Math.PI,ACOS:x=>Math.acos(x)*180/Math.PI,ATAN:x=>Math.atan(x)*180/Math.PI,
SQRT:Math.sqrt,SQ:x=>x*x,ABS:Math.abs,INT:x=>Math.trunc(x),FRAC:x=>x-Math.trunc(x),NEG:x=>-x,LN:Math.log,LOG:Math.log10,EXP:Math.exp,SGN:x=>Math.sign(x)};
function evalExpr(src,Q){
  const s=dec(String(src)).toUpperCase().replace(/\s+/g,'').replace(/DIV/g,'/');let i=0;
  const err=m=>{throw new Error(m)};
  function prim(){
    if(s[i]==='+'){i++;return prim()} if(s[i]==='-'){i++;return -prim()}
    if(s[i]==='('){i++;const v=add();if(s[i]!==')')err('chýba )');i++;return v}
    let m=/^(QL|QR|Q)(\d+)/.exec(s.slice(i));if(m){i+=m[0].length;const k=m[1]+m[2];return Q[k]||0}
    m=/^PI/.exec(s.slice(i));if(m){i+=2;return Math.PI}
    m=/^[A-Z]+/.exec(s.slice(i));if(m&&FNS[m[0]]){i+=m[0].length;return FNS[m[0]](prim())}
    m=/^\d*\.?\d+(E[+-]?\d+)?/.exec(s.slice(i));if(m){i+=m[0].length;return parseFloat(m[0])}
    err('neplatný výraz pri „'+s.slice(i,i+6)+'“')
  }
  function pow(){let v=prim();while(s[i]==='^'){i++;v=Math.pow(v,prim())}return v}
  function mul(){let v=pow();while(s[i]==='*'||s[i]==='/'){const o=s[i++];const r=pow();if(o==='/'&&r===0)err('delenie nulou');v=o==='*'?v*r:v/r}return v}
  function add(){let v=mul();while(s[i]==='+'||s[i]==='-'){const o=s[i++];const r=mul();v=o==='+'?v+r:v-r}return v}
  if(!s)err('prázdny výraz');const v=add();if(i<s.length)err('neočakávané „'+s.slice(i,i+6)+'“');return v
}
function val(str,Q){ // "+10", "-Q5", "+(Q1*2)"
  if(str==null)return NaN;str=dec(String(str).trim());let sg=1;
  if(str[0]==='+'||str[0]==='-'){if(str[0]==='-')sg=-1;str=str.slice(1)}
  if(str==='')return NaN;
  if(/^\d*\.?\d+$/.test(str))return sg*parseFloat(str);
  return sg*evalExpr(str,Q)
}

/* ---------- parser bloku ---------- */
function splitCmt(s){const i=s.indexOf(';');return i<0?[s.trim(),'']:[s.slice(0,i).trim(),s.slice(i+1).trim()]}
const AX=['X','Y','Z','A','B','C','U','V','W'];
function tokPath(rest){
  const o={c:{},m:[],extra:[]};rest=String(rest).replace(/\bF\s+(AUTO|MAX)\b/g,'F$1');
  for(const t of rest.split(/\s+/).filter(Boolean)){
    let m;
    if((m=/^(I?)(X|Y|Z|A|B|C|PR|PA)([+-].*|=.*)$/.exec(t))){o.c[m[2]]={inc:!!m[1],v:m[3].replace(/^=/,'+')};continue}
    if((m=/^R([LR0])$/.exec(t))){o.rc='R'+m[1];continue}
    if((m=/^R([+-]?[\d.].*|[+-]Q.*)$/.exec(t))){o.rad=sv(m[1]);continue}
    if((m=/^DR([+-])$/.exec(t))){o.dr=m[1];continue}
    if((m=/^F(MAX|AUTO|U.*|Z.*)$/.exec(t))){o.f=m[1];continue}
    if((m=/^F([+-]?[\d.].*|Q.*)$/.exec(t))){o.f=m[1];continue}
    if((m=/^M(\d+)$/.exec(t))){o.m.push(+m[1]);continue}
    if((m=/^LEN([+-]?.*)$/.exec(t))){o.len=m[1];continue}
    if((m=/^CCA([+-]?.*)$/.exec(t))){o.cca=m[1];continue}
    o.extra.push(t)
  }
  return o
}
function parse(block){
  const lines=block.split('\n').map(decLine);// raw ostáva, čísla sa čítajú s bodkou
  const [code,cmt]=splitCmt(lines[0].replace(/~\s*$/,''));
  const N={raw:block,cmt,t:'unk'};let m;
  const u=code.toUpperCase();
  if(code===''&&lines[0].trim().startsWith(';'))return Object.assign(N,{t:'comment'});
  if(/^\*/.test(code))return Object.assign(N,{t:'head'});
  if((m=/^BEGIN PGM\s+(\S+)\s+(MM|INCH)$/i.exec(code)))return Object.assign(N,{t:'begin',name:m[1],unit:m[2].toUpperCase()});
  if((m=/^END PGM\s+(\S+)\s+(MM|INCH)$/i.exec(code)))return Object.assign(N,{t:'end',name:m[1],unit:m[2].toUpperCase()});
  if((m=/^BLK FORM 0\.1\s+([XYZ])\s*(.*)$/.exec(u)))return Object.assign(N,{t:'blk1',ax:m[1]},tokPath(m[2]));
  if((m=/^BLK FORM 0\.2\s*(.*)$/.exec(u)))return Object.assign(N,{t:'blk2'},tokPath(m[1]));
  if(/^BLK FORM CYLINDER/.test(u))return Object.assign(N,{t:'blkcyl'});
  if((m=/^TOOL CALL\s*(\d+|"[^"]*"|QS?\d+)?\s*(.*)$/i.exec(code))){
    const o={t:'tcall',tool:m[1]||'',ax:'',S:'',F:'',DL:'',DR:'',DR2:'',extra:[]};
    for(const t of m[2].split(/\s+/).filter(Boolean)){let k;
      if(/^[XYZUVW]$/.test(t))o.ax=t;
      else if((k=/^S(.+)$/.exec(t)))o.S=k[1];
      else if((k=/^F(.+)$/.exec(t)))o.F=k[1];
      else if((k=/^DL(.+)$/.exec(t)))o.DL=k[1];
      else if((k=/^DR2(.+)$/.exec(t)))o.DR2=k[1];
      else if((k=/^DR(.+)$/.exec(t)))o.DR=k[1];
      else o.extra.push(t)}
    return Object.assign(N,o)}
  if((m=/^TOOL DEF\s+(\S+)\s*(.*)$/.exec(code))){const o={t:'tdef',tool:m[1],L:'',R:'',R2:''};let k;
    if((k=/\bL([+-]?[\d.]+)/.exec(m[2])))o.L=k[1];if((k=/\bR(?!2[+-])([+-]?[\d.]+)/.exec(m[2])))o.R=k[1];if((k=/\bR2([+-][\d.]+)/.exec(m[2])))o.R2=k[1];return Object.assign(N,o)}
  if((m=/^(APPR|DEP)\s+(LT|LN|CT|LCT|PLT|PLN|PCT|PLCT)\b\s*(.*)$/.exec(u)))return Object.assign(N,{t:'appr',kw:m[1],mode:m[2]},tokPath(m[3]));
  if((m=/^(FLT|FL|FCT|FC)(?=\s|$)\s*(.*)$/.exec(u)))return Object.assign(N,{t:'fk',kw:m[1]},fkWords(m[2]));
  if((m=/^FPOL(?=\s|$)\s*(.*)$/.exec(u)))return Object.assign(N,{t:'fk',kw:'FPOL'},tokPath(m[1]));
  if((m=/^FSELECT\s*(\d+)\s*$/.exec(u)))return Object.assign(N,{t:'fk',kw:'FSELECT',sel:+m[1]});
  if((m=/^(LP|L|CC|CP|CR|CT|C|RND|CHF)(?=\s|$)\s*(.*)$/.exec(u))){
    if(m[1]==='CHF'){const k=/^([+-]?[\d.]+|Q\d+)?\s*(.*)$/.exec(m[2]);const o=tokPath(k[2]);o.len=k[1]||'';return Object.assign(N,{t:'path',kw:'CHF'},o)}
    return Object.assign(N,{t:'path',kw:m[1]},tokPath(m[2]))}
  if((m=/^CYCL DEF\s+(\d+)\.(\d+)\s*(.*)$/.exec(u)))return Object.assign(N,{t:'oldcyc',n:+m[1],sub:+m[2],rest:m[3]});
  if((m=/^(CYCL DEF|TCH PROBE)\s+(\d+)(?!\.)\s*(.*)$/.exec(u))){
    const q={},qc={};const bad=[];
    for(const ln of lines.slice(1)){const l=ln.replace(/~\s*$/,'').trim();if(!l)continue;
      const k=/^Q(S?\d+)\s*=\s*("[^"]*"|[^;]*?)\s*(?:;(.*))?$/i.exec(l);if(k){q[k[1].toUpperCase()]=k[2].trim();qc[k[1].toUpperCase()]=(k[3]||'').trim()}else bad.push(l)}
    return Object.assign(N,{t:'cycdef',probe:m[1]==='TCH PROBE',n:+m[2],name:m[3],q,qc,bad})}
  if((m=/^SEL PATTERN\s+"([^"]+)"\s*$/i.exec(code))){const f=m[1];const base=f.split(/[\\\/:]/).pop().replace(/\.PNT$/i,'').toUpperCase();return Object.assign(N,{t:'selpat',file:f,base})}
  if(/^PATTERN DEF\b/.test(u)){
    const body=(u.replace(/^PATTERN DEF/,'')+' '+lines.slice(1).map(l=>l.replace(/~\s*$/,'')).join(' ')).toUpperCase();const items=[];const bad=[];
    const re=/(POS|ROW|PAT|FRAME|CIRC|PITCHCIRC)(\d)\s*\(([^)]*)\)/g;let k,rest=body;
    while((k=re.exec(body))){const a={};for(const t of k[3].trim().split(/\s+/).filter(Boolean)){const z=/^(I?)(NUMX|NUMY|NUM|ROTX|ROTY|ROT|START|STEP|DX|DY|X|Y|Z|D)([+-]?(?:[\d.]+|Q\d+))$/.exec(t);if(z)a[z[2]]={inc:!!z[1],v:z[3]};else bad.push(t)}
      items.push({k:k[1],nr:+k[2],a});rest=rest.replace(k[0],'')}
    if(rest.trim())bad.push(rest.trim());
    return Object.assign(N,{t:'patdef',items,bad})}
  if((m=/^CYCL CALL\s+PAT\b\s*(.*)$/.exec(u)))return Object.assign(N,{t:'ccallpat'},tokPath(m[1]));
  if((m=/^CYCL CALL\s+POS\b\s*(.*)$/.exec(u)))return Object.assign(N,{t:'ccallpos'},tokPath(m[1]));
  if((m=/^CYCL CALL\b\s*(.*)$/.exec(u)))return Object.assign(N,{t:'ccall'},tokPath(m[1]));
  if((m=/^LBL\s+(\d+|"[^"]+")$/i.exec(code)))return Object.assign(N,{t:'lbl',lbl:m[1].replace(/"/g,'')});
  if((m=/^CALL LBL\s+(\d+|"[^"]+")(?:\s+REP\s*(\d+))?$/i.exec(code)))return Object.assign(N,{t:'call',lbl:m[1].replace(/"/g,''),rep:m[2]?+m[2]:0});
  if(/^CALL PGM\b/i.test(code))return Object.assign(N,{t:'callpgm'});
  if((m=/^FN\s*(\d+)\s*:\s*(.*)$/i.exec(code)))return Object.assign(N,{t:'fn',fn:+m[1],body:m[2]});
  if((m=/^(QL?R?\d+)\s*=\s*(.+)$/i.exec(code)))return Object.assign(N,{t:'qset',q:m[1].toUpperCase(),expr:m[2]});
  if((m=/^STOP\b\s*(.*)$/.exec(u)))return Object.assign(N,{t:'stop'},tokPath(m[1]));
  if(/^PLANE\b/.test(u))return Object.assign(N,{t:'plane',reset:/RESET/.test(u)});
  if((m=/^TRANS DATUM\s+(AXIS|RESET)\s*(.*)$/.exec(u)))return Object.assign(N,{t:'trans',mode:m[1]},tokPath(m[2]));
  if(/^M\d+(\s+M\d+)*\s*$/.test(u))return Object.assign(N,{t:'misc',m:u.split(/\s+/).map(x=>+x.slice(1))});
  if(/^(FUNCTION|M\d|DECLARE|SEL |SPEC FCT|FN 16|LN |CALL )/.test(u))return Object.assign(N,{t:'misc'});
  return N
}

/* ---------- import / export ---------- */
/* ---- DataMatrix ECC200 (štvorcové symboly 10×10 … 104×104, ASCII kódovanie) ---- */
const DM_SIZES=[[10,8,1,3,5,1],[12,10,1,5,7,1],[14,12,1,8,10,1],[16,14,1,12,12,1],[18,16,1,18,14,1],[20,18,1,22,18,1],[22,20,1,30,20,1],[24,22,1,36,24,1],[26,24,1,44,28,1],
  [32,14,2,62,36,1],[36,16,2,86,42,1],[40,18,2,114,48,1],[44,20,2,144,56,1],[48,22,2,174,68,1],[52,24,2,204,84,2],[64,14,4,280,112,2],[72,16,4,368,144,4],[80,18,4,456,192,4],[88,20,4,576,224,4],[96,22,4,696,272,4],[104,24,4,816,336,6]];
function dmEncode(text){
  const cw=[];const b=[...text].map(ch=>ch.charCodeAt(0));
  for(let i=0;i<b.length;i++){const c=b[i];
    if(c>=48&&c<=57&&i+1<b.length&&b[i+1]>=48&&b[i+1]<=57){cw.push(130+(c-48)*10+(b[i+1]-48));i++}
    else if(c<128)cw.push(c+1);else if(c<256){cw.push(235,c-127)}else cw.push(64)}
  const sz=DM_SIZES.find(z=>z[3]>=cw.length);if(!sz)return null;const[N,dr,reg,nd,ne,nb]=sz;
  if(cw.length<nd)cw.push(129);while(cw.length<nd){const p=cw.length+1;let v=129+((149*p)%253)+1;if(v>254)v-=254;cw.push(v)}
  // Reed-Solomon GF(256), polynóm 301
  const EX=new Array(512),LG=new Array(256);let x=1;for(let i=0;i<255;i++){EX[i]=x;LG[x]=i;x<<=1;if(x&256)x^=301}for(let i=255;i<512;i++)EX[i]=EX[i-255];
  const mul=(a,c)=>a&&c?EX[LG[a]+LG[c]]:0;const nec=ne/nb;
  let g=[1];for(let i=1;i<=nec;i++){const ng=new Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){ng[j]^=g[j];ng[j+1]^=mul(g[j],EX[i])}g=ng}
  const all=cw.slice();for(let i=0;i<ne;i++)all.push(0);
  for(let bk=0;bk<nb;bk++){const d=[];for(let i=bk;i<nd;i+=nb)d.push(cw[i]);const r=new Array(nec).fill(0);
    for(const v of d){const f=v^r[0];r.shift();r.push(0);for(let j=0;j<nec;j++)r[j]^=mul(g[j+1],f)}
    for(let j=0;j<nec;j++)all[nd+bk+j*nb]=r[j]}
  // umiestnenie (ISO/IEC 16022, príloha F)
  const nr=dr*reg,nc=nr;const M=new Int8Array(nr*nc).fill(-1);
  const mod=(r,c,ch,bit)=>{if(r<0){r+=nr;c+=4-((nr+4)%8)}if(c<0){c+=nc;r+=4-((nc+4)%8)}M[r*nc+c]=(all[ch]>>(8-bit))&1};
  const utah=(r,c,ch)=>{mod(r-2,c-2,ch,1);mod(r-2,c-1,ch,2);mod(r-1,c-2,ch,3);mod(r-1,c-1,ch,4);mod(r-1,c,ch,5);mod(r,c-2,ch,6);mod(r,c-1,ch,7);mod(r,c,ch,8)};
  const crn=(ch,L)=>L.forEach((rc,k)=>mod(rc[0],rc[1],ch,k+1));
  let ch=0,row=4,col=0;
  do{if(row===nr&&col===0)crn(ch++,[[nr-1,0],[nr-1,1],[nr-1,2],[0,nc-2],[0,nc-1],[1,nc-1],[2,nc-1],[3,nc-1]]);
    if(row===nr-2&&col===0&&nc%4)crn(ch++,[[nr-3,0],[nr-2,0],[nr-1,0],[0,nc-4],[0,nc-3],[0,nc-2],[0,nc-1],[1,nc-1]]);
    if(row===nr-2&&col===0&&nc%8===4)crn(ch++,[[nr-3,0],[nr-2,0],[nr-1,0],[0,nc-2],[0,nc-1],[1,nc-1],[2,nc-1],[3,nc-1]]);
    if(row===nr+4&&col===2&&!(nc%8))crn(ch++,[[nr-1,0],[nr-1,nc-1],[0,nc-3],[0,nc-2],[0,nc-1],[1,nc-3],[1,nc-2],[1,nc-1]]);
    do{if(row<nr&&col>=0&&M[row*nc+col]<0)utah(row,col,ch++);row-=2;col+=2}while(row>=0&&col<nc);row+=1;col+=3;
    do{if(row>=0&&col<nc&&M[row*nc+col]<0)utah(row,col,ch++);row+=2;col-=2}while(row<nr&&col>=0);row+=3;col+=1}while(row<nr||col<nc);
  if(M[nr*nc-1]<0){M[nr*nc-1]=M[nr*nc-nc-2]=1;M[nr*nc-2]=M[nr*nc-nc-1]=0}
  // symbol s vodiacimi vzormi; r=0 je horný riadok
  const S=new Uint8Array(N*N);const rs=dr+2;
  for(let r=0;r<N;r++)for(let c=0;c<N;c++){const rr=r%rs,cc=c%rs;let v;
    if(cc===0||rr===rs-1)v=1;else if(rr===0)v=cc%2===0?1:0;else if(cc===rs-1)v=rr%2;else v=M[((r/rs|0)*dr+rr-1)*nc+(c/rs|0)*dr+cc-1];S[r*N+c]=v}
  return{n:N,m:S,cw:all}}
/* body vzoru PATTERN DEF v programových súradniciach: [{x,y,z}] */
function patPoints(items,Q){const pts=[];const g=(a,k,d)=>a[k]?val(sv(a[k].v),Q):d;const rad=Math.PI/180;let last=null;
  for(const it of items){const a=it.a;
    if(it.k==='POS'){let x=g(a,'X',0),y=g(a,'Y',0),z=g(a,'Z',0);if(last){if(a.X&&a.X.inc)x+=last.x;if(a.Y&&a.Y.inc)y+=last.y;if(a.Z&&a.Z.inc)z+=last.z}if(!a.X&&last)x=last.x;if(!a.Y&&last)y=last.y;last={x,y,z};pts.push(last)}
    else if(it.k==='ROW'){const x0=g(a,'X',0),y0=g(a,'Y',0),d=g(a,'D',0),n=Math.round(g(a,'NUM',1)),r=g(a,'ROT',0)*rad,z=g(a,'Z',0);for(let k=0;k<n;k++)pts.push({x:x0+k*d*Math.cos(r),y:y0+k*d*Math.sin(r),z})}
    else if(it.k==='PAT'||it.k==='FRAME'){const x0=g(a,'X',0),y0=g(a,'Y',0),dx=g(a,'DX',0),dy=g(a,'DY',0),nx=Math.round(g(a,'NUMX',1)),ny=Math.round(g(a,'NUMY',1)),r=g(a,'ROT',0),z=g(a,'Z',0);
      const a1=(r+g(a,'ROTX',0))*rad,a2=(r+g(a,'ROTY',0))*rad;
      for(let j=0;j<ny;j++)for(let k0=0;k0<nx;k0++){const k=j%2?nx-1-k0:k0;if(it.k==='FRAME'&&j>0&&j<ny-1&&k>0&&k<nx-1)continue;
        pts.push({x:x0+k*dx*Math.cos(a1)-j*dy*Math.sin(a2),y:y0+k*dx*Math.sin(a1)+j*dy*Math.cos(a2),z})}}
    else{const cx=g(a,'X',0),cy=g(a,'Y',0),R=g(a,'D',0)/2,n=Math.round(g(a,'NUM',1)),st=g(a,'START',0),z=g(a,'Z',0);const step=it.k==='CIRC'?360/Math.max(1,n):g(a,'STEP',0);
      for(let k=0;k<n;k++){const an=(st+k*step)*rad;pts.push({x:cx+R*Math.cos(an),y:cy+R*Math.sin(an),z})}}}
  return pts}
/* ---- tabuľky bodov .PNT ---- */
function parsePNT(txt,fallbackName){const L=txt.replace(/\r/g,'').split('\n');let name=fallbackName||'TAB',unit='MM',hdr=null,cols=[];const rows=[];
  for(const raw of L){const l=raw.replace(/\s+$/,'');if(!l.trim())continue;let m;
    if((m=/^\s*BEGIN\s+(\S+?)\s*(?:\.PNT)?\s+(MM|INCH)\b/i.exec(l))){name=m[1].replace(/\.PNT$/i,'');unit=m[2].toUpperCase();continue}
    if(/^\s*\[END\]/i.test(l))break;
    if(!hdr&&/^\s*NR\b/i.test(l)){hdr=l;const re=/\S+/g;let k;while((k=re.exec(l)))cols.push({n:k[0].toUpperCase(),s:k.index});continue}
    if(!hdr)continue;
    // pevné stĺpce podľa hlavičky, inak oddelené medzerami
    let o={};cols.forEach((c,j)=>{o[c.n]=l.slice(c.s,j+1<cols.length?cols[j+1].s:undefined).trim()});
    const num=v=>v===''||/^[+-]?[\d.,]+$/.test(v);
    if(!['X','Y','Z'].every(k=>o[k]===undefined||num(o[k]))){o={};const t=l.trim().split(/\s+/);cols.forEach((c,j)=>o[c.n]=t[j]||'')}
    rows.push({x:dec(o.X||''),y:dec(o.Y||''),z:dec(o.Z||''),fade:o.FADE||'',clamp:o.CLAMP||''})}
  return{name:name.toUpperCase(),unit,rows}}
function exportPNT(t){const f=v=>{v=dec(String(v==null?'':v).trim());if(v==='')return '';const n=+v;return isNaN(n)?v:(n<0?'-':'+')+fnum(Math.abs(n)).replace(/^\+/,'')};
  const pad=(v,w)=>String(v).padEnd(w,' ');
  const out=['BEGIN '+t.name+'.PNT '+(t.unit||'MM'),pad('NR',10)+pad('X',16)+pad('Y',16)+pad('Z',16)+pad('FADE',6)+'CLAMP'];
  t.rows.forEach((r,k)=>out.push((pad(k,10)+pad(f(r.x),16)+pad(f(r.y),16)+pad(f(r.z),16)+pad(/^Y/i.test(r.fade||'')?'Y':'',6)+f(r.clamp)).replace(/\s+$/,'')));
  out.push('[END]');return toAscii(out.join('\r\n')+'\r\n')}
function importText(txt){
  const out=[];let cont=false,inCyc=false,usedTilde=false;
  for(let raw of txt.replace(/\r/g,'').split('\n')){
    if(!raw.trim())continue;
    let l=raw.trim();
    const isQ=/^QS?\d+\s*=/i.test(l)&&!/^\d+\s/.test(raw.trim());
    // parameter bez ~ sa pripojí k cyklu len ak cyklus nepoužíva ~ a číslo Q patrí tomuto cyklu (inak je to samostatné priradenie Q)
    const qn=isQ?/^QS?(\d+)/i.exec(l)[1]:null;const own=inCyc&&isQ&&(!CY[inCyc]||CY[inCyc].q.map(String).includes(qn)||CY[inCyc].q.map(String).includes('S'+qn));
    if(cont||(own&&!usedTilde)){out[out.length-1]+='\n'+l.replace(/\s*~\s*$/,'');const was=cont;cont=/~\s*$/.test(l);if(was&&!cont)inCyc=false;continue}
    l=l.replace(/^N?\d+\s+/,'');
    // ~ na konci poznámky alebo nadpisu je len text; pokračovanie riadka platí pre cykly, sondu, PATTERN DEF a bloky bez poznámky
    cont=/~\s*$/.test(l)&&!/^[;*]/.test(l)&&(!l.includes(';')||/^(?:CYCL DEF\s+\d+(?!\.|\d)|TCH PROBE\s+\d+(?!\.|\d)|PATTERN DEF)/i.test(l));if(cont)l=l.replace(/\s*~\s*$/,'');
    const cm=/^(?:CYCL DEF|TCH PROBE)\s+(\d+)(\s|$)/.exec(l);inCyc=cm&&!/^CYCL DEF\s+\d+\.\d/.test(l)?+cm[1]:false;usedTilde=cont;
    out.push(l)
  }
  return out
}
function padQ(line){const k=/^(QS?\d+\s*=\s*(?:"[^"]*"|\S+))\s*(;.*)?$/.exec(line);if(!k)return line;return k[2]?(k[1].padEnd(14,' ')+k[2]):k[1]}
function exportText(blocks){
  return blocks.map((b,i)=>{const ls=b.split('\n');
    return ls.map((l,j)=>(j===0?i+' '+l:'    '+padQ(l))+(j<ls.length-1?' ~':'')).join('\n')}).join('\n')+'\n'
}

/* ---------- geometria ---------- */
const hyp=(x,y)=>Math.sqrt(x*x+y*y);
function arcPts(cx,cy,x0,y0,x1,y1,ccw,z0,z1,full){
  const r=hyp(x0-cx,y0-cy);const a0=Math.atan2(y0-cy,x0-cx),a1=Math.atan2(y1-cy,x1-cx);
  let sw=a1-a0;
  if(ccw){while(sw<=1e-9)sw+=2*Math.PI}else{while(sw>=-1e-9)sw-=2*Math.PI}
  if(!full&&Math.abs(Math.abs(sw)-2*Math.PI)<1e-6&&hyp(x1-x0,y1-y0)>1e-4)sw=ccw?sw-2*Math.PI:sw+2*Math.PI;
  return arcSweep(cx,cy,r,a0,sw,z0,z1)
}
function arcSweep(cx,cy,r,a0,sw,z0,z1){
  const n=Math.max(6,Math.ceil(Math.abs(sw)/(Math.PI/36)));const p=[];
  for(let i=0;i<=n;i++){const a=a0+sw*i/n;p.push([cx+r*Math.cos(a),cy+r*Math.sin(a),z0+(z1-z0)*i/n])}
  p.arc={cx,cy,sw};return p
}
const left=d=>[-d[1],d[0]],right=d=>[d[1],-d[0]];
const norm=(x,y)=>{const l=hyp(x,y)||1;return[x/l,y/l]};

/* ---------- korekcia polomeru (ekvidištanta) ---------- */
const TAU=2*Math.PI;
function mkEl(pts,arc){const A=pts[0],B=pts[pts.length-1];
  if(arc){const r=hyp(A[0]-arc.c[0],A[1]-arc.c[1]);return{t:'A',c:arc.c,r,sw:arc.sw,A,B}}
  return{t:'L',A,B}}
const elLen=e=>e.t==='L'?hyp(e.B[0]-e.A[0],e.B[1]-e.A[1]):Math.abs(e.sw)*e.r;
function tanAt(e,P){if(e.t==='L')return norm(e.B[0]-e.A[0],e.B[1]-e.A[1]);const u=norm(P[0]-e.c[0],P[1]-e.c[1]);return e.sw>0?left(u):right(u)}
function offEl(e,d){
  if(e.t==='L'){const n=left(tanAt(e));return{t:'L',S:[e.A[0]+n[0]*d,e.A[1]+n[1]*d],E:[e.B[0]+n[0]*d,e.B[1]+n[1]*d]}}
  const r2=e.r-d*Math.sign(e.sw);if(r2<=1e-6)return null;const k=r2/e.r;
  return{t:'A',c:e.c,r:r2,sw:e.sw,S:[e.c[0]+(e.A[0]-e.c[0])*k,e.c[1]+(e.A[1]-e.c[1])*k],E:[e.c[0]+(e.B[0]-e.c[0])*k,e.c[1]+(e.B[1]-e.c[1])*k]}}
function interEl(o1,o2,P){
  const C=[];
  const LL=(a,b)=>{const d1=[a.E[0]-a.S[0],a.E[1]-a.S[1]],d2=[b.E[0]-b.S[0],b.E[1]-b.S[1]];const den=d1[0]*d2[1]-d1[1]*d2[0];if(Math.abs(den)<1e-12)return;
    const t=((b.S[0]-a.S[0])*d2[1]-(b.S[1]-a.S[1])*d2[0])/den;C.push([a.S[0]+d1[0]*t,a.S[1]+d1[1]*t])};
  const LA=(l,c)=>{const d=[l.E[0]-l.S[0],l.E[1]-l.S[1]],f=[l.S[0]-c.c[0],l.S[1]-c.c[1]];const a=d[0]*d[0]+d[1]*d[1],b=2*(f[0]*d[0]+f[1]*d[1]),cc=f[0]*f[0]+f[1]*f[1]-c.r*c.r;
    let D=b*b-4*a*cc;if(D<0){if(D>-1e-9*a)D=0;else return}D=Math.sqrt(D);for(const t of[(-b-D)/(2*a),(-b+D)/(2*a)])C.push([l.S[0]+d[0]*t,l.S[1]+d[1]*t])};
  const AA=(a,b)=>{const dx=b.c[0]-a.c[0],dy=b.c[1]-a.c[1],d=hyp(dx,dy);if(d<1e-12||d>a.r+b.r+1e-9||d<Math.abs(a.r-b.r)-1e-9)return;
    const x=(d*d+a.r*a.r-b.r*b.r)/(2*d);const h=Math.sqrt(Math.max(0,a.r*a.r-x*x));const mx=a.c[0]+dx*x/d,my=a.c[1]+dy*x/d;C.push([mx-dy*h/d,my+dx*h/d],[mx+dy*h/d,my-dx*h/d])};
  if(o1.t==='L'&&o2.t==='L')LL(o1,o2);else if(o1.t==='L')LA(o1,o2);else if(o2.t==='L')LA(o2,o1);else AA(o1,o2);
  let best=null,bd=Infinity;for(const p of C){const d=hyp(p[0]-P[0],p[1]-P[1]);if(d<bd){bd=d;best=p}}return best}
function sweepTo(c,S,E,sw){const a0=Math.atan2(S[1]-c[1],S[0]-c[0]),a1=Math.atan2(E[1]-c[1],E[0]-c[0]);let s=a1-a0;
  if(sw>0){while(s<=1e-9)s+=TAU}else{while(s>=-1e-9)s-=TAU}
  if(hyp(S[0]-E[0],S[1]-E[1])<1e-6&&Math.abs(sw)>TAU-1e-3)s=sw;return{a0,s}}
/* els: [{pts,arc}] v poradí; d>0 = vľavo (RL). Vráti out: body pre každý prvok, bad: indexy porušení */
function offsetChain(els,d,closed){
  const E=els.map(x=>mkEl(x.pts,x.arc));const n=E.length;const out=new Array(n),bad=[];
  if(Math.abs(d)<1e-9){return{out:els.map(x=>x.pts.map(p=>p.slice())),bad}}
  const flat=E.map(e=>elLen(e)<1e-6);const O=E.map((e,k)=>flat[k]?null:offEl(e,d));
  O.forEach((o,k)=>{if(!o&&!flat[k])bad.push(k)});
  const idx=[];for(let k=0;k<n;k++)if(O[k])idx.push(k);
  const extra=new Array(n).fill(null);
  const pairs=[];for(let j=0;j<idx.length-1;j++)pairs.push([idx[j],idx[j+1]]);if(closed&&idx.length>1)pairs.push([idx[idx.length-1],idx[0]]);
  for(const [a,b] of pairs){const o1=O[a],o2=O[b];const P=E[a].B;const t1=tanAt(E[a],E[a].B),t2=tanAt(E[b],E[b].A);
    const cr=t1[0]*t2[1]-t1[1]*t2[0],dt=t1[0]*t2[0]+t1[1]*t2[1];const z=els[a].pts[els[a].pts.length-1][2];
    if(Math.abs(cr)<1e-6&&dt>0){o2.S=o1.E.slice();continue}
    if(cr*d<0||Math.abs(cr)<1e-6){const u0=[o1.E[0]-P[0],o1.E[1]-P[1]],u1=[o2.S[0]-P[0],o2.S[1]-P[1]];const a0=Math.atan2(u0[1],u0[0]);let s=Math.atan2(u1[1],u1[0])-a0;
      if(d<0){while(s<=1e-9)s+=TAU}else{while(s>=-1e-9)s-=TAU}extra[a]=arcSweep(P[0],P[1],Math.abs(d),a0,s,z,z);continue}
    const X=interEl(o1,o2,P);if(!X){bad.push(a);extra[a]=[[o1.E[0],o1.E[1],z],[o2.S[0],o2.S[1],z]];continue}
    o1.E=X;o2.S=X.slice()}
  let lastP=null;
  for(let k=0;k<n;k++){const src=els[k].pts,za=src[0][2],zb=src[src.length-1][2];const o=O[k];
    if(!o){let pp=lastP;if(!pp){const nx=idx.find(j=>j>k);pp=nx!==undefined?O[nx].S:[src[0][0],src[0][1]]}
      out[k]=flat[k]?[[pp[0],pp[1],za],[pp[0],pp[1],zb]]:src.map(p=>p.slice());continue}
    let p;
    if(o.t==='L'){const d0=[E[k].B[0]-E[k].A[0],E[k].B[1]-E[k].A[1]];if((o.E[0]-o.S[0])*d0[0]+(o.E[1]-o.S[1])*d0[1]<-1e-6)bad.push(k);p=[[o.S[0],o.S[1],za],[o.E[0],o.E[1],zb]]}
    else{const w=sweepTo(o.c,o.S,o.E,o.sw);if(Math.abs(w.s)>Math.abs(o.sw)+0.05)bad.push(k);p=arcSweep(o.c[0],o.c[1],o.r,w.a0,w.s,za,zb)}
    if(extra[k])p=p.concat(extra[k].slice(1));out[k]=p;lastP=p[p.length-1]}
  return{out,bad:[...new Set(bad)]}
}
function compensate(moves,W){
  let chain=[];
  const proc=ch=>{
    if(ch.length<1)return;const endFree=ch.length>1&&ch[ch.length-1].endFree;
    const core=ch.slice(1,endFree?-1:undefined);if(!core.length)return;
    const m0=core[0];const d=(m0.rc==='RR'?-1:1)*(m0.mir||1)*(m0.R||0);if(!d)return;
    const r=offsetChain(core.map(m=>({pts:m.pts,arc:m.arc})),d,false);
    core.forEach((m,k)=>m.cpts=r.out[k]);
    const f=ch[0];const s0=r.out[0][0];f.cpts=[f.pts[0],[s0[0],s0[1],f.pts[f.pts.length-1][2]]];
    if(endFree){const l=ch[ch.length-1],e=r.out[r.out.length-1].slice(-1)[0];l.cpts=[[e[0],e[1],l.pts[0][2]],l.pts[l.pts.length-1]]}
    for(const k of r.bad)W(core[k].i,'Korekcia '+m0.rc+': nástroj (R'+fnum(m0.R)+') je príliš veľký pre tento prvok – porušenie kontúry');
  };
  for(const mv of moves){const path=mv.k==='f'||mv.k==='r';const comp=path&&(mv.rc==='RL'||mv.rc==='RR');
    if(comp){chain.push(mv);if(mv.endFree){proc(chain);chain=[]}continue}
    if(chain.length){if(path){mv.endFree=true;chain.push(mv)}proc(chain);chain=[]}}
  if(chain.length)proc(chain)
}

/* ---------- simulácia ---------- */
/* ---- FK voľné programovanie kontúr: slová bloku a numerický riešič ---- */
function fkWords(rest){
  rest=rest.replace(/\bF\s+(AUTO|MAX)\b/g,'F$1').replace(/\b(I?(?:LEN|PAR|DP|RAN|RX|RY|D|CCA|AN|R))\s+(?=[+-]?(?:\d|\.|Q\d))/g,'$1');
  const o={w:{},m:[],extra:[],unsup:[]};
  for(const t of rest.split(/\s+/).filter(Boolean)){let m;
    if((m=/^R([LR0])$/.exec(t))){o.rc='R'+m[1];continue}
    if((m=/^DR([+-])$/.exec(t))){o.dr=m[1];continue}
    if((m=/^CLSD([+-])$/.exec(t))){o.w['CLSD'+m[1]]='1';continue}
    if((m=/^F(MAX|AUTO)$/.exec(t))){o.f=m[1];continue}
    if((m=/^F([+-]?[\d.].*|Q\d+)$/.exec(t))){o.f=m[1];continue}
    if((m=/^M(\d+)$/.exec(t))){o.m.push(+m[1]);continue}
    if((m=/^(I?)(X|Y|PR|PA|AN|LEN|CCX|CCY|CCPR|CCPA|CCA|P[123]X|P[123]Y|PDX|PDY|DP|PAR|D|R)([+-]?(?:[\d.]+|Q\d+))$/.exec(t))){o.w[(m[1]||'')+m[2]]=m[3];continue}
    if(/^(R(?:X|Y|PR|PA|AN|CCX|CCY|CCPR|CCPA)|IR?CC(?:PR|PA)|IPAR)/.test(t)){o.unsup.push(t);continue}
    o.extra.push(t)}
  return o}
function gauss(A,b){const n=b.length;for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;if(Math.abs(A[p][c])<1e-300)return null;[A[c],A[p]]=[A[p],A[c]];[b[c],b[p]]=[b[p],b[c]];
    for(let r=c+1;r<n;r++){const f=A[r][c]/A[c][c];if(!f)continue;for(let k=c;k<n;k++)A[r][k]-=f*A[c][k];b[r]-=f*b[c]}}
  const x=new Array(n).fill(0);for(let r=n-1;r>=0;r--){let s=b[r];for(let k=r+1;k<n;k++)s-=A[r][k]*x[k];x[r]=s/A[r][r]}return x}
function nullSpace(J,nV,tol){// J: riadky = rovnice; vráti bázu jadra
  const A=J.map(r=>r.slice());const piv=[];let row=0;
  for(let c=0;c<nV&&row<A.length;c++){let p=row;for(let r=row+1;r<A.length;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;if(Math.abs(A[p][c])<tol)continue;
    [A[row],A[p]]=[A[p],A[row]];const d=A[row][c];for(let k=0;k<nV;k++)A[row][k]/=d;
    for(let r=0;r<A.length;r++)if(r!==row&&A[r][c]){const f=A[r][c];for(let k=0;k<nV;k++)A[r][k]-=f*A[row][k]}piv.push(c);row++}
  const B=[];for(let c=0;c<nV;c++){if(piv.includes(c))continue;const v=new Array(nV).fill(0);v[c]=1;piv.forEach((pc,r)=>{v[pc]=-A[r][c]});B.push(v)}return B}
// els: [{j,kw,n:{čísla},dr,sel,pole}] ; S0 štart, t0 smer predchádzajúceho prvku; ref(j) už vyriešené bloky
function fkSolve(els,S0,t0,scale,ref){
  const segs=[],msgs=[];const L=Math.max(20,scale||100);
  const nrm=v=>{const l=Math.hypot(v[0],v[1]);return l>1e-12?[v[0]/l,v[1]/l]:[0,0]},cr=(a,b)=>a[0]*b[1]-a[1]*b[0],dt=(a,b)=>a[0]*b[0]+a[1]*b[1],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],len=v=>Math.hypot(v[0],v[1]);
  const ua=a=>[Math.cos(a*Math.PI/180),Math.sin(a*Math.PI/180)],perp=v=>[-v[1],v[0]],deg=v=>Math.atan2(v[1],v[0])*180/Math.PI;
  const isArc=e=>e.kw==='FC'||e.kw==='FCT',nv=e=>isArc(e)?4:2,has=(n,k)=>n[k]!==undefined;
  let a0=0,pos=S0.slice(),tan=t0?t0.slice():null,prevLine=true;let G=[],off=[],nV=0,pins=[],xPrev=[];
  const geo=x=>{const out=[];let S=pos,t=tan;
    G.forEach((e,g)=>{const o=off[g];let E,C=null,te;const s=e.dr==='-'?-1:1;
      if(isArc(e)){C=[x[o],x[o+1]];E=[x[o+2],x[o+3]];te=nrm(perp(sub(E,C)).map(v=>v*s))}else{E=[x[o],x[o+1]];te=nrm(sub(E,S))}
      out.push({e,S,E,C,s,ts:t,te,prevLine:g>0?!isArc(G[g-1]):prevLine});S=E;t=te});return out};
  const anOf=(n,z)=>has(n,'AN')?ua(n.AN):has(n,'IAN')&&z.ts?ua(deg(z.ts)+n.IAN):null;
  const refDir=(j,gs)=>{const h=gs.find(z=>z.e.j===j);if(h&&!h.C)return{d:nrm(sub(h.E,h.S)),P:h.S};const sg=segs.find(z=>z.j===j);if(sg&&!sg.arc)return{d:nrm(sub(sg.E,sg.S)),P:sg.S};const r=ref(j);if(r&&!r.arc)return{d:nrm(sub(r.E,r.S)),P:r.S};return null};
  const res=x=>{const gs=geo(x);const r=[];
    gs.forEach((z,g)=>{const n=z.e.n,S=z.S,E=z.E,C=z.C,p=z.e.pole||[0,0];
      if(has(n,'X'))r.push(E[0]-n.X);if(has(n,'IX'))r.push(E[0]-(S[0]+n.IX));if(has(n,'Y'))r.push(E[1]-n.Y);if(has(n,'IY'))r.push(E[1]-(S[1]+n.IY));
      {const pr=has(n,'PR')?n.PR:has(n,'IPR')?len(sub(S,p))+n.IPR:null;const pa=has(n,'PA')?n.PA:has(n,'IPA')?deg(sub(S,p))+n.IPA:null;
        if(pr!==null&&pa!==null){const u=ua(pa);r.push(E[0]-(p[0]+pr*u[0]),E[1]-(p[1]+pr*u[1]))}else if(pr!==null)r.push(len(sub(E,p))-pr);else if(pa!==null)r.push(cr(sub(E,p),ua(pa))/L)}
      if(has(n,'LEN'))r.push(len(sub(E,S))-n.LEN);
      if(has(n,'CLSD-'))r.push(E[0]-S0[0],E[1]-S0[1]);
      const an=anOf(n,z);
      if(!C){const d=nrm(sub(E,S));
        if(an)r.push(cr(d,an)*L);
        if(z.e.kw==='FLT'&&z.ts)r.push(cr(d,z.ts)*L);
        if(has(n,'PDX')&&has(n,'PDY')&&has(n,'D'))r.push(Math.abs(cr(d,sub([n.PDX,n.PDY],S)))-Math.abs(n.D));
        for(const q of['P1','P2','P3'])if(has(n,q+'X')&&has(n,q+'Y'))r.push(cr(d,sub([n[q+'X'],n[q+'Y']],S)));
        if(has(n,'PAR')){const rd=refDir(n.PAR,gs);if(rd){r.push(cr(d,rd.d)*L);if(has(n,'DP'))r.push(Math.abs(cr(rd.d,sub(S,rd.P)))-Math.abs(n.DP))}}
      }else{const rs=len(sub(S,C));r.push(rs-len(sub(E,C)));
        if(has(n,'R'))r.push(rs-Math.abs(n.R));
        if(has(n,'CCX'))r.push(C[0]-n.CCX);if(has(n,'ICCX'))r.push(C[0]-(S[0]+n.ICCX));if(has(n,'CCY'))r.push(C[1]-n.CCY);if(has(n,'ICCY'))r.push(C[1]-(S[1]+n.ICCY));
        if(has(n,'CCPR')&&has(n,'CCPA')){const u=ua(n.CCPA);r.push(C[0]-(p[0]+n.CCPR*u[0]),C[1]-(p[1]+n.CCPR*u[1]))}else if(has(n,'CCPR'))r.push(len(sub(C,p))-n.CCPR);else if(has(n,'CCPA'))r.push(cr(sub(C,p),ua(n.CCPA))/L);
        const tS=nrm(perp(sub(S,C)).map(v=>v*z.s));
        if(an)r.push(cr(tS,an)*L);
        if(z.e.kw==='FCT'&&z.ts)r.push(cr(tS,z.ts)*L);
        if(has(n,'CCA')){const a=z.s*n.CCA*Math.PI/180,v=sub(S,C);const w=[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a)];r.push(cr(nrm(w),nrm(sub(E,C)))*L)}
        if(has(n,'PDX')&&has(n,'PDY')&&has(n,'D'))r.push(Math.abs(len(sub([n.PDX,n.PDY],C))-rs)-Math.abs(n.D));
        for(const q of['P1','P2','P3'])if(has(n,q+'X')&&has(n,q+'Y'))r.push(len(sub([n[q+'X'],n[q+'Y']],C))-rs)}});
    // pripnuté vetvy (výber FSELECT alebo jediné riešenie)
    for(const p of pins){const z=gs[p.g];r.push(z.S[0]-p.S[0],z.S[1]-p.S[1]);if(z.C)r.push(z.C[0]-p.C[0],z.C[1]-p.C[1]);else r.push(cr(nrm(sub(z.E,z.S)),p.d)*L);if(p.E)r.push(z.E[0]-p.E[0],z.E[1]-p.E[1])}
    return r};
  const valid=x=>{const gs=geo(x);for(const z of gs){const n=z.e.n;
      if(!z.C){const d=sub(z.E,z.S);if(len(d)<1e-6)return false;const u=nrm(d);const an=anOf(n,z);if(an&&dt(u,an)<0)return false;
        if(z.e.kw==='FLT'&&z.ts&&dt(u,z.ts)<0)return false;if(has(n,'PA')&&!has(n,'PR')&&dt(sub(z.E,z.e.pole||[0,0]),ua(n.PA))<0)return false}
      else{const rs=len(sub(z.S,z.C));if(rs<1e-6)return false;const tS=nrm(perp(sub(z.S,z.C)).map(v=>v*z.s));const an=anOf(n,z);if(an&&dt(tS,an)<0)return false;
        if(z.e.kw==='FCT'&&z.ts&&dt(tS,z.ts)<0)return false;
        if(has(n,'CCA')){const a=z.s*n.CCA*Math.PI/180,v=sub(z.S,z.C);const w=[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a)];if(dt(w,sub(z.E,z.C))<0)return false}}}
    for(const p of pins){const z=gs[p.g];if(!z.C&&dt(nrm(sub(z.E,z.S)),p.d)<0)return false}
    return true};
  const norm2=r=>r.reduce((a,v)=>a+v*v,0);
  const jac=(x,r)=>{const J=r.map(()=>new Array(nV).fill(0));const h=1e-7*L;for(let c=0;c<nV;c++){const x2=x.slice();x2[c]+=h;const r2=res(x2);for(let q=0;q<r.length;q++)J[q][c]=(r2[q]-r[q])/h}return J};
  const lm=x=>{let r=res(x),f=norm2(r),lam=1e-3;
    for(let it=0;it<80&&f>1e-24*L*L;it++){const J=jac(x,r);
      const A=[],b=[];for(let a=0;a<nV;a++){A.push(new Array(nV).fill(0));let s=0;for(let q=0;q<r.length;q++)s+=J[q][a]*r[q];b.push(-s);for(let c=0;c<nV;c++){let t=0;for(let q=0;q<r.length;q++)t+=J[q][a]*J[q][c];A[a][c]=t}}
      let ok=false;for(let tr=0;tr<14;tr++){const M=A.map((row,a)=>row.map((v,c)=>a===c?v+lam*(v+1e-9):v));const d=gauss(M,b.slice());if(!d||d.some(v=>!isFinite(v))){lam*=10;continue}
        const x2=x.map((v,c)=>v+d[c]);const r2=res(x2),f2=norm2(r2);if(f2<f){x=x2;r=r2;f=f2;lam=Math.max(1e-15,lam/4);ok=true;break}lam*=10}
      if(!ok)break}
    return{x,f}};
  let seed=987654;const rnd=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648};
  const solveAll=()=>{const sols=[];let lastNew=0;const nNew=nv(G[G.length-1]);const tries=120+80*G.length;
    for(let t=0;t<tries;t++){const sc=t%3===0?L*0.3:t%3===1?L:L*2.5;const fresh=t%3!==0;// väčšina štartov: nepripnuté prvky náhodne
      const x=[];G.forEach((e,g)=>{const n=e.n;const o=off[g];const old=o<xPrev.length&&(!fresh||pinned.has(g));
        const rx=()=>pos[0]+(rnd()*2-1)*sc,ry=()=>pos[1]+(rnd()*2-1)*sc;
        if(old){for(let c=0;c<nv(e);c++)x.push(xPrev[o+c]);
          if(fresh){const pn=pins.find(p=>p.g===g);if(pn&&!pn.E){const k=x.length;const d=e.kw==='FL'||e.kw==='FLT'?pn.d:null;
            if(d){const t=(rnd()*2-1)*2*sc;x[k-2]=pn.S[0]+d[0]*t;x[k-1]=pn.S[1]+d[1]*t}else{x[k-2]=rx();x[k-1]=ry()}}}
          return}
        if(isArc(e))x.push(has(n,'CCX')?n.CCX:rx(),has(n,'CCY')?n.CCY:ry());x.push(has(n,'X')?n.X:rx(),has(n,'Y')?n.Y:ry())});
      if(t-lastNew>70&&t>100)break;// dlhšie nič nové – stačí
      const s=lm(x);if(s.f>1e-16*L*L||!valid(s.x))continue;if(!sols.some(o=>o.every((v,c)=>Math.abs(v-s.x[c])<1e-6*L))){sols.push(s.x);lastNew=t}}
    return sols};
  const sigOf=(x,g,withE)=>{const z=geo(x)[g];const s=[z.S[0],z.S[1]];if(z.C)s.push(z.C[0],z.C[1]);else{const d=nrm(sub(z.E,z.S));s.push(d[0]*L,d[1]*L)}if(withE)s.push(z.E[0],z.E[1]);return s};
  const determined=(x,fn)=>{const r=res(x);const J=jac(x,r);const B=nullSpace(J,nV,1e-6);const h=1e-5;const s0=fn(x);
    return B.every(v0=>{const mx=Math.max(...v0.map(Math.abs))||1;const v=v0.map(c=>c/mx);const x2=x.map((a,c)=>a+h*v[c]*L);const s1=fn(x2);return s1.every((a,c)=>Math.abs(a-s0[c])/(h*L)<1e-3)})};
  const commit=x=>{const gs=geo(x);gs.forEach(z=>segs.push({j:z.e.j,arc:!!z.C,S:z.S,E:z.E,C:z.C,dr:z.s<0?'-':'+'}));const l=gs[gs.length-1];pos=l.E;tan=l.te;prevLine=!l.C;G=[];off=[];nV=0;pins=[];xPrev=[]};
  const pinned=new Set();
  const dropFirst=x=>{const gs=geo(x);const z=gs[0];segs.push({j:z.e.j,arc:!!z.C,S:z.S,E:z.E,C:z.C,dr:z.s<0?'-':'+'});const w=nv(G[0]);
    pos=z.E;tan=z.te;prevLine=!z.C;G=G.slice(1);off=off.slice(1).map(o=>o-w);nV-=w;pins=pins.filter(p=>p.g>0).map(p=>Object.assign({},p,{g:p.g-1}));
    const np=new Set();pinned.forEach(g=>{if(g>0)np.add(g-1)});pinned.clear();np.forEach(g=>pinned.add(g));return x.slice(w)};
  for(let k=0;k<els.length;k++){const e=els[k];off.push(nV);G.push(e);nV+=nv(e);
    const sols=solveAll();
    if(!sols.length){msgs.push({j:e.j,l:'e',m:'FK: údaje sú v rozpore – kontúra nemá riešenie (blok '+G[0].j+(G.length>1?'–'+e.j:'')+')'});return{segs,msgs,fail:true}}
    const g=G.length-1;const full=determined(sols[0],x=>x);
    // prvky, ktorých nosná geometria je teraz určená a ešte nie sú pripnuté (vrátane tohto)
    const newly=[];for(let h=0;h<=g;h++){if(pinned.has(h))continue;const wE=full||determined(sols[0],x=>{const z=geo(x)[h];return[z.E[0],z.E[1]]});
      if(wE||determined(sols[0],x=>sigOf(x,h,false)))newly.push({h,wE})}
    let chosen=sols[0];
    if(newly.length){const sig=x=>[].concat(...newly.map(q=>sigOf(x,q.h,q.wE)));
      const vars=[];for(const s0 of sols){const sg=sig(s0);if(!vars.some(v=>v.sg.every((a2,c)=>Math.abs(a2-sg[c])<1e-5*L)))vars.push({sg,x:s0})}
      fkOrder(vars,geo,newly.map(q=>q.h),G[newly[newly.length-1].h]);
      const own=newly.find(q=>q.h===g&&G[g].sel)?G[g].sel:0;const pend=newly.map(q=>G[q.h]).filter(z=>z.sel&&z!==G[g]);
      const sel=own||(pend.length?pend[pend.length-1].sel:0);const selAt=own?e:(pend.length?pend[pend.length-1]:e);
      if(vars.length>1){if(sel){if(sel>vars.length)msgs.push({j:selAt.j,l:'e',m:'FSELECT '+sel+': FK má tu len '+vars.length+' riešenia'});chosen=vars[Math.min(sel,vars.length)-1].x}
        else{chosen=vars[0].x;msgs.push({j:e.j,l:'w',m:'FK: '+vars.length+' možné riešenia bez FSELECT – simulácia použila 1., skontrolujte tvar v grafike'})}}
      else{chosen=vars[0].x;if(own>1)msgs.push({j:e.j,l:'w',m:'FSELECT '+own+': simulácia našla len jedno riešenie'})}
      for(const q of newly){const z=geo(chosen)[q.h];pins.push({g:q.h,S:z.S,C:z.C,d:z.C?null:nrm(sub(z.E,z.S)),E:q.wE?z.E:null});pinned.add(q.h)}}
    xPrev=chosen.slice();
    if(full){commit(chosen);pinned.clear();continue}
    // začiatok skupiny, ktorý je už úplne určený, odovzdáme (menej neznámych = rýchlejšie)
    while(G.length>1){const r=res(xPrev);const J=jac(xPrev,r);const B=nullSpace(J,nV,1e-6);const w=nv(G[0]);
      if(B.every(v=>{const mx=Math.max(...v.map(Math.abs))||1;return v.slice(0,w).every(c=>Math.abs(c)/mx<1e-6)}))xPrev=dropFirst(xPrev);else break}}
  if(G.length){msgs.push({j:G[G.length-1].j,l:'e',m:'FK kontúra nie je jednoznačne určená – chýbajú údaje (blok '+G[0].j+(G.length>1?'–'+G[G.length-1].j:'')+')'});return{segs,msgs,fail:true}}
  return{segs,msgs}}
// poradie riešení pre FSELECT
// Poradie riešení pre FSELECT – odvodené z príkladov FK v príručke TNC 640 (FK2: 3/2/3/2, FK3: 2/2/1/4) a programu zo stroja:
// priorita: skoršie prvky skôr; v prvku 1. nosná geometria, 2. začiatočný bod, 3. koncový bod.
// Bod na známej priamke (predchádzajúci prvok, X=konšt. → smer +Y, Y=konšt. → smer +X): zostupne v smere priamky.
// Priesečník dvoch kružníc (napr. stred dotykového oblúka): vzostupne (nižšie Y, pri rovnakom Y menšie X).
// Dve rovnobežné priamky (vzdialenosť D od bodu): najprv tá, od ktorej je bod vľavo.
let FKORD=null;const FKCACHE=new Map();
function fkOrder(vars,geoF,hs,e){const zOf=x=>geoF(x)[hs[hs.length-1]];if(FKORD)FKORD(vars,zOf,e,'pred');
  const eps=1e-6;const has=(n,k)=>n[k]!==undefined;
  const along=(a,b,dir)=>{const da=a[0]*dir[0]+a[1]*dir[1],db=b[0]*dir[0]+b[1]*dir[1];return Math.abs(da-db)<1e-7?0:db-da};// zostupne
  const lineDir=(a,b)=>{let d=[b[0]-a[0],b[1]-a[1]];const l=Math.hypot(d[0],d[1])||1;d=[d[0]/l,d[1]/l];if(d[1]<-1e-9||(Math.abs(d[1])<=1e-9&&d[0]<0))d=[-d[0],-d[1]];return d};
  const same=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<eps;
  const desc=(a,b,dir)=>same(a,b)?0:along(a,b,dir||lineDir(a,b)),asc=(a,b)=>-desc(a,b);
  const dirL=z=>{const d=[z.E[0]-z.S[0],z.E[1]-z.S[1]];const l=Math.hypot(...d)||1;return[d[0]/l,d[1]/l]};
  const cmpOne=(a,b,ga,h)=>{const n=a.e.n;
    if(a.C&&b.C&&!same(a.C,b.C)){const kx=has(n,'CCX')||has(n,'ICCX'),ky=has(n,'CCY')||has(n,'ICCY');
      if(kx&&!ky)return desc(a.C,b.C,[0,1]);if(ky&&!kx)return desc(a.C,b.C,[1,0]);
      const nx=ga[h+1],pv=ga[h-1];// stred na rovnobežke so susednou priamkou
      if(nx&&!nx.C)return desc(a.C,b.C,dirL(nx));if(pv&&!pv.C)return desc(a.C,b.C,dirL(pv));if(!pv&&a.prevLine&&a.ts)return desc(a.C,b.C,a.ts);
      return asc(a.C,b.C)}
    if(!a.C&&!b.C){const da=[a.E[0]-a.S[0],a.E[1]-a.S[1]],db=[b.E[0]-b.S[0],b.E[1]-b.S[1]];const la=Math.hypot(...da)||1,lb=Math.hypot(...db)||1;
      const ua=[da[0]/la,da[1]/la],ub=[db[0]/lb,db[1]/lb];
      if(Math.abs(ua[0]-ub[0])<1e-6&&Math.abs(ua[1]-ub[1])<1e-6&&!same(a.S,b.S)){const P=has(n,'PDX')&&has(n,'PDY')?[n.PDX,n.PDY]:[0,0];
        const sa=ua[0]*(P[1]-a.S[1])-ua[1]*(P[0]-a.S[0]),sb=ub[0]*(P[1]-b.S[1])-ub[1]*(P[0]-b.S[0]);if(Math.abs(sa-sb)>1e-6)return sb-sa;
        return desc(a.S,b.S,ua)}}
    if(!same(a.S,b.S)){if(!a.C){const d=[a.E[0]-a.S[0],a.E[1]-a.S[1]];const l=Math.hypot(...d)||1;return desc(a.S,b.S,[d[0]/l,d[1]/l])}
      if(a.prevLine&&a.ts)return desc(a.S,b.S,a.ts);return asc(a.S,b.S)}
    if(!same(a.E,b.E)){if(has(n,'X')||has(n,'IX'))return desc(a.E,b.E,[0,1]);if(has(n,'Y')||has(n,'IY'))return desc(a.E,b.E,[1,0]);return desc(a.E,b.E)}
    return 0};
  vars.sort((A,B)=>{const ga=geoF(A.x),gb=geoF(B.x);for(const h of hs){const c=cmpOne(ga[h],gb[h],ga,h);if(c)return c}return 0});
  if(FKORD)FKORD(vars,zOf,e,'po')}
function simulate(blocks,toolTable,opt){
  opt=opt||{};
  const nodes=blocks.map(parse);
  const msgs=[];const W=(i,m)=>msgs.push({i,l:'w',m}),E=(i,m)=>msgs.push({i,l:'e',m});
  // chyba závislá od polomeru nástroja: ak nástroj nie je v tabuľke, polomer je len predpoklad (R5) → len upozornenie
  const ER=(i,m)=>S.tRguess?W(i,m+' – polomer R'+fnum(S.tR)+' je len predpoklad, nástroj '+S.tool+' nie je v tabuľke nástrojov; doplňte ho'):E(i,m);
  const moves=[];const Q=Object.assign({},opt.Q||{});const tools=[];
  const S={P:{x:0,y:0,z:0},known:{x:false,y:false,z:false},F:0,fmaxOnce:false,rc:'R0',cc:null,lastDir:null,
    tool:null,tR:0,tR2:0,spindle:false,cyc:null,m89:false,pend:null,stock:null,tr:{dx:0,dy:0,dz:0,mx:1,my:1,mz:1,rot:0,scl:1,sx:1,sy:1,sz:1},sl14:null,sl20:null,plane:false,unit:'MM'};
  const labels={};nodes.forEach((n,i)=>{if(n.t==='lbl'&&n.lbl!=='0'){if(labels[n.lbl]!==undefined)E(i,'LBL '+n.lbl+' je definované viackrát');labels[n.lbl]=i}});
  // statické kontroly
  if(!nodes.length||nodes[0].t!=='begin')E(0,'Program musí začínať blokom BEGIN PGM');
  const last=nodes.length-1;
  if(last<0||nodes[last].t!=='end')E(Math.max(0,last),'Program musí končiť blokom END PGM');
  else if(nodes[0].t==='begin'&&(nodes[0].name!==nodes[last].name||nodes[0].unit!==nodes[last].unit))E(last,'END PGM sa nezhoduje s BEGIN PGM ('+nodes[0].name+' '+nodes[0].unit+')');
  nodes.forEach((n,i)=>{
    if(n.t==='unk')E(i,'Neznámy alebo chybný blok');
    if(n.t==='fk'&&n.unsup&&n.unsup.length)W(i,'FK údaj '+n.unsup.join(' ')+' sa v simulácii neuvažuje');
    if(n.extra&&n.extra.length)E(i,'Nerozpoznané slovo: '+n.extra.join(' '));
    if(n.t==='call'&&n.lbl!=='0'&&labels[n.lbl]===undefined)E(i,'CALL LBL '+n.lbl+': návestie neexistuje');
    if(n.t==='cycdef'&&!CY[n.n])W(i,(n.probe?'Snímací cyklus ':'Cyklus ')+n.n+' aplikácia nepozná – kontroluje sa len syntax');
    if(n.t==='cycdef'&&CY[n.n]&&(CY[n.n].g==='probe')!==!!n.probe)E(i,n.probe?'Cyklus '+n.n+' sa zapisuje ako CYCL DEF':'Cyklus '+n.n+' je snímací – zapisuje sa ako TCH PROBE');
    if(n.t==='cycdef'&&CY[n.n]){const L=CY[n.n].q,miss=L.filter(q=>n.q[qKey(q)]===undefined);if(miss.length){const lastHave=Math.max(-1,...L.map((q,k)=>n.q[qKey(q)]!==undefined?k:-1));const tail=miss.every(q=>L.indexOf(q)>lastHave);if(tail)W(i,'Chýbajú parametre Q'+miss.join(', Q')+' – pridané v novších verziách softvéru TNC (34059x-17). Na staršom stroji v poriadku, inak ich doplňte (Upraviť → vyplniť).');else E(i,'Chýbajú parametre: Q'+miss.join(', Q'))}
      const ex=Object.keys(n.q).filter(q=>!CY[n.n].q.map(qKey).includes(q));if(ex.length)W(i,'Parametre navyše pre tento cyklus: Q'+ex.join(', Q'));
      if(n.bad.length)E(i,'Chybný riadok parametra: '+n.bad[0])}
    if(n.t==='cycdef')for(const k in n.q)if(qBad(n.q[k]))E(i,'Q'+k+'='+n.q[k]+': neplatná hodnota – slovo sa píše bez znamienka');else if(n.q[k]==='')E(i,'Q'+k+': prázdna hodnota parametra');
    {const b=badNum(n.raw);if(b)E(i,'Neplatné číslo „'+b+'“')}
    if(n.t==='begin'&&i>0)E(i,'BEGIN PGM môže byť len na začiatku');
    if(n.t==='end'&&i!==last)E(i,'END PGM musí byť posledný blok');
    if(n.t==='path'&&(n.kw==='C'||n.kw==='CR'||n.kw==='CP')&&n.kw!=='CR'&&!n.dr)E(i,n.kw+': chýba smer otáčania DR+ / DR−');
    if(n.t==='path'&&n.kw==='CR'&&(!n.rad||!n.dr))E(i,'CR: chýba polomer R a/alebo smer DR');
    if(/[^\x00-\x7F]/.test(n.raw))W(i,'Obsahuje znaky s diakritikou – pri exporte sa nahradia (TNC ich nepodporuje)');
  });
  if(nodes[0]&&nodes[0].t==='begin')S.unit=nodes[0].unit;
  const blk={};
  const toM=p=>{const t=S.tr;let x=p.x*t.mx*t.scl*t.sx,y=p.y*t.my*t.scl*t.sy,z=p.z*t.mz*t.scl*t.sz;const a=t.rot*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return[x*c-y*s+t.dx,x*s+y*c+t.dy,z+t.dz]};
  const toP=m=>{const t=S.tr;const a=-t.rot*Math.PI/180,c=Math.cos(a),s=Math.sin(a);const x=m[0]-t.dx,y=m[1]-t.dy;return{x:(x*c-y*s)/(t.mx*t.scl*t.sx),y:(x*s+y*c)/(t.my*t.scl*t.sy),z:(m[2]-t.dz)/(t.mz*t.scl*t.sz)}};
  const retrans=fn=>{const m=toM(S.P);fn();S.P=toP(m)};
  const allKnown=()=>S.known.x&&S.known.y&&S.known.z;
  /* ---- FK: súvislé úseky blokov FL/FC/FLT/FCT/FPOL/FSELECT sa riešia naraz, výsledok sú bežné bloky L / C ---- */
  const fkAt={},fkN={},fkSeg={};
  for(let j=0;j<nodes.length;j++){if(nodes[j].t!=='fk')continue;let b=j;
    while(b+1<nodes.length){const x=nodes[b+1];if(x.t==='fk'||x.t==='comment'||x.t==='head'||(x.t==='path'&&(x.kw==='RND'||x.kw==='CHF')))b++;else break}
    const R={a:j,b};for(let k=j;k<=b;k++)fkAt[k]=R;j=b}
  const fkNum=v=>{const s=(v>=0?'+':'')+(+v.toFixed(6));return s==='+-0'?'+0':s};
  function fkRun(R){
    for(let j=R.a;j<=R.b;j++)delete fkN[j];
    const els=[];let pole=S.fpol||[0,0];
    for(let j=R.a;j<=R.b;j++){const n=nodes[j];if(n.t!=='fk')continue;
      if(n.kw==='FPOL'){pole=[n.c.X?val(n.c.X.v,Q):pole[0],n.c.Y?val(n.c.Y.v,Q):pole[1]];S.fpol=pole;fkN[j]={t:'comment',raw:n.raw};continue}
      if(n.kw==='FSELECT'){if(els.length)els[els.length-1].sel=n.sel;else W(j,'FSELECT bez predchádzajúceho FK bloku');fkN[j]={t:'comment',raw:n.raw};continue}
      const num={};let bad=false;for(const k in n.w){const v=val(n.w[k],Q);if(isNaN(v)){E(j,'FK: chybná hodnota '+k);bad=true}else num[k]=v}
      if(bad){fkN[j]={t:'comment',raw:n.raw};continue}
      if(n.kw==='FC'||n.kw==='FCT'){if(!n.dr)E(j,n.kw+': chýba smer otáčania DR+ / DR−')}
      els.push({j,kw:n.kw,n:num,dr:n.dr||'+',pole:pole.slice()})}
    if(!els.length)return;
    const S0=[S.P.x,S.P.y],t0=S.lastDir?[S.lastDir[0],S.lastDir[1]]:null;
    const st=S.stock?Math.hypot(S.stock.max[0]-S.stock.min[0],S.stock.max[1]-S.stock.min[1]):100;
    const r6=v=>Math.round(v*1e6)/1e6;
    // kľúč s relatívnymi číslami blokov – po vložení/zmazaní riadku nad kontúrou sa výsledok len posunie
    const j0=els[0].j;const key=JSON.stringify([els.map(e=>[e.j-j0,e.kw,e.n,e.dr,e.sel||0,e.pole]),S0.map(r6),t0&&t0.map(r6),Math.round(st)]);
    let res,hit=FKCACHE.get(key);
    if(hit){const d=j0-hit.j0;res=d?{segs:hit.res.segs.map(g=>Object.assign({},g,{j:g.j+d})),msgs:hit.res.msgs.map(m=>Object.assign({},m,{j:m.j+d,m:m.m.replace(/\(blok (\d+)(?:–(\d+))?\)/,(x,a,b)=>'(blok '+(+a+d)+(b?'–'+(+b+d):'')+')')}))}:hit.res}
    else{const refs={};for(const k in fkSeg)refs[k]=fkSeg[k];res=fkSolve(els,S0,t0,st,j=>refs[j]||null);if(!els.some(e=>e.n&&e.n.PAR!==undefined)){/* PAR odkazuje na absolútne číslo bloku – necachovať */FKCACHE.set(key,{res,j0});if(FKCACHE.size>300)FKCACHE.delete(FKCACHE.keys().next().value)}}
    for(const m of res.msgs)(m.l==='e'?E:W)(m.j,m.m);
    for(const g of res.segs){const src=nodes[g.j];fkSeg[g.j]=g;
      const c={X:{inc:false,v:fkNum(g.E[0])},Y:{inc:false,v:fkNum(g.E[1])}};
      fkN[g.j]=g.arc?{t:'path',kw:'C',raw:src.raw,cmt:'',c,m:src.m||[],extra:[],rc:src.rc,f:src.f,dr:g.dr,fkcc:g.C.slice()}
        :{t:'path',kw:'L',raw:src.raw,cmt:'',c,m:src.m||[],extra:[],rc:src.rc,f:src.f}}
    for(let j=R.a;j<=R.b;j++)if(nodes[j].t==='fk'&&!fkN[j])fkN[j]={t:'comment',raw:nodes[j].raw}
  }
  function push(kind,ptsP,i){ // ptsP v programových súradniciach, ptsP[0]=štart
    const pts=ptsP.map(p=>toM({x:p[0],y:p[1],z:p[2]}));
    if(!allKnown()){return null}
    const mir=(S.tr.mx*S.tr.my)<0?-1:1;
    const mv={k:kind,pts,i,F:kind==='r'||kind==='cr'?0:S.F,R:S.tR,R2:S.tR2,cone:S.tCone||0,tool:S.tool,rc:(kind==='r'||kind==='f')?S.rc:'R0',mir};
    if(ptsP.arc){const c=toM({x:ptsP.arc.cx,y:ptsP.arc.cy,z:0});mv.arc={c:[c[0],c[1]],sw:ptsP.arc.sw*mir}}
    if(kind==='f'&&!S.spindle&&S.tool!==null)W(i,'Posuv do materiálu bez zapnutého vretena (M3/M4)');
    if(kind==='f'&&S.F<=0)E(i,'Nie je zadaný posuv F');
    moves.push(mv);if(kind==='f'||kind==='c')cutIdx(mv);else if(kind==='cr')rapidCheck(mv,i);return mv
  }
  /* K1: rýchloposuv cyklu do materiálu – výška materiálu = vrch BLK FORM znížený o predchádzajúce rezné pohyby (mriežka 10 mm) */
  const CUTS=new Map(),CS=10,once=new Set();
  function onceMsg(f,i,key,m){const k=i+'|'+key;if(once.has(k))return;once.add(k);f(i,m)}
  function cutIdx(mv){const R=mv.R||0;const p=mv.pts;for(let k=1;k<p.length;k++){const a=p[k-1],b=p[k];
    const x0=Math.floor((Math.min(a[0],b[0])-R)/CS),x1=Math.floor((Math.max(a[0],b[0])+R)/CS),y0=Math.floor((Math.min(a[1],b[1])-R)/CS),y1=Math.floor((Math.max(a[1],b[1])+R)/CS);
    if((x1-x0+1)*(y1-y0+1)>40000)continue;const sg=[a,b,R];
    for(let ix=x0;ix<=x1;ix++)for(let iy=y0;iy<=y1;iy++){const key=ix+','+iy;const c=CUTS.get(key);if(c)c.push(sg);else CUTS.set(key,[sg])}}}
  function matTop(x,y){const st=S.stock;if(!st||x<=st.min[0]+1e-6||x>=st.max[0]-1e-6||y<=st.min[1]+1e-6||y>=st.max[1]-1e-6)return -Infinity;
    let h=st.max[2];const c=CUTS.get(Math.floor(x/CS)+','+Math.floor(y/CS));
    if(c)for(const [a,b,R] of c){const dx=b[0]-a[0],dy=b[1]-a[1],L2=dx*dx+dy*dy;let t=L2>1e-12?((x-a[0])*dx+(y-a[1])*dy)/L2:0;t=t<0?0:t>1?1:t;
      const ex=a[0]+t*dx-x,ey=a[1]+t*dy-y;if(ex*ex+ey*ey<=R*R+1e-6){const z=L2>1e-12?a[2]+(b[2]-a[2])*t:Math.min(a[2],b[2]);if(z<h)h=z}}
    return h}
  function rapidCheck(mv,i){if(!S.stock)return;const p=mv.pts;
    // len nájazd smerom dole (prípadné Q203/Q200); odjazdy po obrábaní generuje simulácia zjednodušene
    for(let k=1;k<p.length;k++){const a=p[k-1],b=p[k];if(!(b[2]<a[2]-1e-6))continue;const L=hyp(b[0]-a[0],b[1]-a[1]);const n=Math.min(50,Math.max(1,Math.ceil(L/2)));
      for(let s=(k===1?1:0);s<=n;s++){const t=s/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,z=a[2]+(b[2]-a[2])*t;const h=matTop(x,y);
        if(z<h-0.01&&z>S.stock.min[2]+0.01){onceMsg(W,i,'rap','Rýchloposuv cyklu do materiálu: nástroj ide FMAX na Z'+sgn(z)+' pod materiál (Z'+sgn(h)+') – skontrolujte súradnicu povrchu Q203 a bezpečnostnú vzdialenosť Q200');return}}}}
  function lineTo(t,i,kind){
    const a=[S.P.x,S.P.y,S.P.z];const mv=push(kind,[a,[t.x,t.y,t.z]],i);
    const d=[t.x-a[0],t.y-a[1]];if(hyp(d[0],d[1])>1e-6)S.lastDir=norm(d[0],d[1]);
    for(const k of['x','y','z'])if(t[k]!==S.P[k]||t['k'+k])S.known[k]=true;
    S.P={x:t.x,y:t.y,z:t.z};
    // rapid do materiálu
    if(mv&&kind==='r'&&S.stock){const st=S.stock;const e=mv.pts[1];if(e[2]<st.max[2]-1e-6&&e[0]>st.min[0]&&e[0]<st.max[0]&&e[1]>st.min[1]&&e[1]<st.max[1])W(i,'FMAX pod povrch polotovaru – hrozí kolízia');}
    return mv
  }
  function target(n,i){
    const t={x:S.P.x,y:S.P.y,z:S.P.z};
    for(const [ax,k] of [['X','x'],['Y','y'],['Z','z']]){const c=n.c[ax];if(!c)continue;
      const v=val(c.v,Q);if(isNaN(v)){E(i,'Chybná hodnota '+ax);continue}
      t[k]=c.inc?S.P[k]+v:v;t['k'+k]=true;if(c.inc&&!S.known[k])W(i,'Prírastková súradnica I'+ax+' z neznámej polohy')}
    return t
  }
  function feedOf(n,i,dflt){
    if(n.f==='MAX')return'r';if(n.f==='AUTO')return 'f';
    if(n.f){const v=val(sv(n.f),Q);if(!isNaN(v))S.F=v;else E(i,'Chybný posuv')}
    return dflt||'f'
  }
  function mfun(n,i,pre){
    for(const m of n.m){
      if(pre){if(m===3||m===4||m===13||m===14)S.spindle=true}else{
        if(m===5||m===0||m===2||m===30)S.spindle=false;
        if(m===99){callCycle(i);S.m89=false}if(m===89){if(!S.m89)callCycle(i);S.m89=true}/* M89 platí na konci bloku (aj v bloku s M89), M99 ho ruší */if(m===2||m===30)return 'end'}
    }
  }
  function applyPend(mv,i){
    if(!S.pend||!mv)return;const p=S.pend;S.pend=null;
    const prev=p.mv;if(!prev||prev.pts.length!==2||mv.pts.length!==2||prev.k==='r'){W(p.i,(p.t==='RND'?'RND':'CHF')+' sa zobrazuje len medzi dvoma priamkami');return}
    const A=prev.pts[0],B=prev.pts[1],Cp=mv.pts[1];
    const d1=norm(B[0]-A[0],B[1]-A[1]),d2=norm(Cp[0]-B[0],Cp[1]-B[1]);
    const l1=hyp(B[0]-A[0],B[1]-A[1]),l2=hyp(Cp[0]-B[0],Cp[1]-B[1]);
    const cr=d1[0]*d2[1]-d1[1]*d2[0];const dot=d1[0]*d2[0]+d1[1]*d2[1];
    if(Math.abs(cr)<1e-9){E(p.i,p.t+' medzi rovnobežnými priamkami');return}
    let t=p.t==='CHF'?p.v:p.v*Math.tan(Math.acos(Math.max(-1,Math.min(1,dot)))/2);
    if(t>l1+1e-6||t>l2+1e-6){E(p.i,p.t+' je väčšie ako susedné prvky kontúry');return}
    const P1=[B[0]-d1[0]*t,B[1]-d1[1]*t,B[2]],P2=[B[0]+d2[0]*t,B[1]+d2[1]*t,B[2]];
    prev.pts[1]=P1;mv.pts[0]=P2;
    let seg;
    if(p.t==='CHF')seg=[P1,P2];else{const n1=cr>0?left(d1):right(d1);const cx=P1[0]+n1[0]*p.v,cy=P1[1]+n1[1]*p.v;seg=arcPts(cx,cy,P1[0],P1[1],P2[0],P2[1],cr>0,B[2],B[2])}
    const mvR={k:'f',pts:seg,i:p.i,F:p.F||mv.F,R:mv.R,R2:mv.R2,tool:mv.tool,rc:mv.rc,mir:mv.mir};if(seg.arc)mvR.arc={c:[seg.arc.cx,seg.arc.cy],sw:seg.arc.sw};
    moves.splice(moves.indexOf(mv),0,mvR)
  }
  function peekDir(i){ // smer prvého prvku kontúry po APPR
    for(let j=i+1;j<nodes.length;j++){let n=nodes[j];
      if(fkAt[j]){if(!fkN[j]&&fkAt[j].a===j)fkRun(fkAt[j]);n=fkN[j]||n}
      if(n.t==='comment'||n.t==='head')continue;
      if(n.t==='path'&&(n.kw==='L')){const t=target(n,j);const d=[t.x-S.P.x,t.y-S.P.y];if(hyp(d[0],d[1])>1e-6)return norm(d[0],d[1])}
      if(n.t==='path'&&n.kw==='C'&&(n.fkcc||S.cc)){const cc=n.fkcc||S.cc;const r=norm(S.P.x-cc[0],S.P.y-cc[1]);return n.dr==='-'?right(r):left(r)}
      if(n.t==='path'&&(n.kw==='CR'||n.kw==='C'||n.kw==='CT')){const t=target(n,j);const d=[t.x-S.P.x,t.y-S.P.y];if(hyp(d[0],d[1])>1e-6)return norm(d[0],d[1])}
      return null}
    return null
  }
  function sideOf(d,rc){return rc==='RR'?right(d):left(d)}
  function appr(n,i){
    const rc=n.rc||S.rc;const kind=feedOf(n,i);const m0=moves.length;
    if(n.kw==='APPR'){S.rc=rc;const mark=()=>{if(moves[m0])moves[m0].startFree=true};
      if(/^P/.test(n.mode)){W(i,'Polárne APPR sa zobrazuje zjednodušene');const t=target(n,i);lineTo(t,i,kind);mark();return}
      const tP=target(n,i);
      const z0=S.P.z;const P=[tP.x,tP.y];
      const save=S.P;S.P={x:tP.x,y:tP.y,z:tP.z};const d=peekDir(i)||S.lastDir||[1,0];S.P=save;
      if(rc==='R0')W(i,'APPR bez korekcie RL/RR');
      const sd=sideOf(d,rc);const ccw=rc!=='RR';const R0=Math.abs(val(n.rad||'+0',Q));
      const R=R0+(rc!=='R0'&&R0>0?(S.tR||0):0);// R v APPR CT/LCT je polomer dráhy stredu nástroja (príručka TNC 640) – kontúrový oblúk je o polomer nástroja väčší
      if(n.mode==='LT'||n.mode==='LN'){const L=Math.abs(val(sv(n.len||'0'),Q));if(!(L>0))E(i,'Chýba LEN');
        const H=n.mode==='LT'?[P[0]-d[0]*L,P[1]-d[1]*L]:[P[0]+sd[0]*L,P[1]+sd[1]*L];
        lineTo({x:H[0],y:H[1],z:z0},i,kind);lineTo({x:P[0],y:P[1],z:tP.z},i,kind)}
      else{
        if(!(R0>0))E(i,'Chýba polomer R');
        const c=[P[0]+sd[0]*R,P[1]+sd[1]*R];let T;
        if(n.mode==='CT'){const a=val(sv(n.cca||'90'),Q)*Math.PI/180*(ccw?-1:1);const vx=P[0]-c[0],vy=P[1]-c[1];T=[c[0]+vx*Math.cos(a)-vy*Math.sin(a),c[1]+vx*Math.sin(a)+vy*Math.cos(a)]}
        else{const vx=S.P.x-c[0],vy=S.P.y-c[1];const d0=hyp(vx,vy);const Rt=R0>0?R0:R;// dotyčnica zo štartu (stred nástroja) ku kružnici dráhy stredu
          if(d0<=Rt){E(i,'Štartovací bod leží vnútri nábehovej kružnice');T=[S.P.x,S.P.y]}
          else{const al=Math.acos(Rt/d0),b=Math.atan2(vy,vx);let best=null;
            for(const s of[1,-1]){const tt=[c[0]+R*Math.cos(b+s*al),c[1]+R*Math.sin(b+s*al)];const tg=ccw?left(norm(tt[0]-c[0],tt[1]-c[1])):right(norm(tt[0]-c[0],tt[1]-c[1]));
              if((tt[0]-S.P.x)*tg[0]+(tt[1]-S.P.y)*tg[1]>0)best=tt}T=best||[S.P.x,S.P.y]}}
        lineTo({x:T[0],y:T[1],z:z0},i,kind);
        const ap=arcPts(c[0],c[1],T[0],T[1],P[0],P[1],ccw,z0,tP.z);const mv=push(kind,ap,i);S.P={x:P[0],y:P[1],z:tP.z};S.lastDir=d}
      S.lastDir=d;mark();return}
    // DEP
    const d=S.lastDir||[1,0];const sd=sideOf(d,S.rc);const ccw=S.rc!=='RR';
    if(S.rc==='R0')W(i,'DEP bez aktívnej korekcie RL/RR');
    if(n.mode==='LT'||n.mode==='LN'){const L=Math.abs(val(sv(n.len||'0'),Q));const H=n.mode==='LT'?[S.P.x+d[0]*L,S.P.y+d[1]*L]:[S.P.x+sd[0]*L,S.P.y+sd[1]*L];lineTo({x:H[0],y:H[1],z:S.P.z},i,kind)}
    else if(/^P/.test(n.mode)){const t=target(n,i);lineTo(t,i,kind)}
    else{const R0=Math.abs(val(n.rad||'+0',Q));if(!(R0>0))E(i,'Chýba polomer R');const R=R0+(S.rc!=='R0'&&R0>0?(S.tR||0):0);// polomer dráhy stredu nástroja
      const c=[S.P.x+sd[0]*R,S.P.y+sd[1]*R];let T;
      if(n.mode==='CT'){const a=val(sv(n.cca||'90'),Q)*Math.PI/180*(ccw?1:-1);const vx=S.P.x-c[0],vy=S.P.y-c[1];T=[c[0]+vx*Math.cos(a)-vy*Math.sin(a),c[1]+vx*Math.sin(a)+vy*Math.cos(a)]}
      else{const t=target(n,i);const vx=t.x-c[0],vy=t.y-c[1];const d0=hyp(vx,vy);const Rt=R0>0?R0:R;
        if(d0<=Rt){E(i,'Koncový bod leží vnútri odjazdovej kružnice');T=[S.P.x,S.P.y]}else{const al=Math.acos(Rt/d0),b=Math.atan2(vy,vx);let best=null;
          for(const s of[1,-1]){const tt=[c[0]+R*Math.cos(b+s*al),c[1]+R*Math.sin(b+s*al)];const tg=ccw?left(norm(tt[0]-c[0],tt[1]-c[1])):right(norm(tt[0]-c[0],tt[1]-c[1]));
            if((t.x-tt[0])*tg[0]+(t.y-tt[1])*tg[1]>0)best=tt}T=best||[S.P.x,S.P.y]}
      }
      const ap=arcPts(c[0],c[1],S.P.x,S.P.y,T[0],T[1],ccw,S.P.z,S.P.z);push(kind,ap,i);S.P={x:T[0],y:T[1],z:S.P.z};
      if(n.mode==='LCT'){const t=target(n,i);lineTo(t,i,kind)}}
    if(moves.length>m0)moves[moves.length-1].endFree=true;
    S.rc='R0'
  }
  /* ---- cykly ---- */
  // TNC: parametre cyklu sú globálne Q parametre – CYCL DEF ich nastaví, cyklus číta ich aktuálnu hodnotu pri volaní (FN 0: Q203=... medzi volaniami platí)
  function qGlob(n){for(const k in n.q){if(!/^\d+$/.test(k))continue;let r=NaN;try{r=val(sv(n.q[k]),Q)}catch(e){}if(typeof r==='number'&&isFinite(r))Q['Q'+k]=r;else delete Q['Q'+k]}}
  function qv(cyc,q){const v=cyc.q[q];if(v===undefined)return qDef(cyc.n,q);const g=Q['Q'+q];if(typeof g==='number'&&isFinite(g))return g;const r=val(sv(v),Q);return isNaN(r)?qDef(cyc.n,q):r}
  function rrect(cx,cy,L,Wd,r,rot,z){ // zaoblený obdĺžnik okolo stredu
    const p=[];const hl=L/2,hw=Wd/2;r=Math.max(0,Math.min(r,hl,hw));
    const cs=[[hl-r,hw-r,0],[-hl+r,hw-r,90],[-hl+r,-hw+r,180],[hl-r,-hw+r,270]];
    p.push([hl,0]);
    for(const [x,y,a] of cs){if(r<1e-6){p.push([x,y]);continue}for(let k=0;k<=6;k++){const t=(a+15*k)*Math.PI/180;p.push([x+r*Math.cos(t),y+r*Math.sin(t)])}}
    p.push([hl,0]);
    const ra=rot*Math.PI/180,c=Math.cos(ra),s=Math.sin(ra);
    return p.map(([x,y])=>[cx+x*c-y*s,cy+x*s+y*c,z])
  }
  function circ(cx,cy,r,z){return arcSweep(cx,cy,r,0,2*Math.PI,z,z)}
  function slot(cx,cy,L,Wd,rot,z){const r=Wd/2,h=Math.max(0,L/2-r);const p=[];
    for(let k=0;k<=18;k++){const t=(-90+10*k)*Math.PI/180;p.push([h+r*Math.cos(t),r*Math.sin(t)])}
    for(let k=0;k<=18;k++){const t=(90+10*k)*Math.PI/180;p.push([-h+r*Math.cos(t),r*Math.sin(t)])}
    p.push(p[0]);const ra=rot*Math.PI/180,c=Math.cos(ra),s=Math.sin(ra);return p.map(([x,y])=>[cx+x*c-y*s,cy+x*s+y*c,z])}
  function levels(top,bot,step){const z=[];if(!(step>0))step=Math.abs(top-bot)||1;let c=top;let n=0;while(c-step>bot+1e-6&&n<40){c-=step;z.push(c);n++}z.push(bot);return z}
  function runCycle(cyc,x,y,i,ovr){
    const q=k=>ovr&&ovr[k]!==undefined?ovr[k]:qv(cyc,k);const n=cyc.n;const R=S.tR||0;
    const top=q(203),clr=top+q(200),clr2=top+Math.max(q(200),q(204));
    let depth=q(201);
    if(CY[n]&&CY[n].q.includes(200)&&q(200)<0)onceMsg(E,i,'q200','Cyklus '+n+': bezpečnostná vzdialenosť Q200 je záporná ('+sgn(q(200))+') – musí byť kladná, inak nástroj ide rýchloposuvom pod povrch');
    if(CY[n]&&CY[n].g==='sl')return runSL(cyc,x,y,i);
    if(depth>0&&CY[n]&&CY[n].q.includes(201)&&n!==240)W(i,'Cyklus '+n+': hĺbka Q201 je kladná – TNC obrába smerom nahor alebo hlási chybu');
    const bot=top+depth;const start=[x,y,S.P.z];
    const seq=[];const add=(k,p)=>seq.push({k,p});
    add('cr',[start,[x,y,Math.max(S.P.z,clr)],[x,y,clr]]);
    const g=CY[n]?CY[n].g:null;
    if(g==='drill'&&n!==208){
      let b=bot;if(n===240&&q(343)===1)b=top-Math.abs(q(344))/2;
      if(n===204){b=top-q(250)-q(249)-1;add('cr',[[x,y,clr],[x,y,b]]);add('c',[[x,y,b],[x,y,top-q(250)+q(249)]]);add('cr',[[x,y,top-q(250)+q(249)],[x,y,clr2]])}else{
      add('c',[[x,y,clr],[x,y,b]]);add('cr',[[x,y,b],[x,y,clr2]])}}
    else if(g==='thread'){
      const ext=n===267;const D=q(335);const rr=ext?D/2+R:D/2-R;const pitch=Math.abs(q(239))||1;
      if(rr<=0){ER(i,'Nástroj je väčší ako menovitý priemer závitu Q335');return false}
      if(n===264||n===265){const hd=n===264?top+q(356):bot;add('c',[[x,y,clr],[x,y,hd]]);add('cr',[[x,y,hd],[x,y,clr]])}
      if(n===263){add('c',[[x,y,clr],[x,y,top+q(356)]]);add('cr',[[x,y,top+q(356)],[x,y,clr]])}
      const turns=Math.min(200,Math.abs(bot-top)/pitch);const sx=ext?x+rr+2*R:x;
      add('cr',[[x,y,clr],[sx,y,clr],[sx,y,bot]]);
      const h=arcSweep(x,y,rr,0,(q(239)>=0?1:-1)*q(351)*turns*2*Math.PI,bot,top);h.unshift([sx,y,bot]);add('c',h);
      const e=h[h.length-1];add('cr',[e,[sx,y,e[2]],[x,y,clr2]])}
    else if(n===254){
      const rc=q(375)/2,cx=q(216),cy=q(217),w=q(219)/2-R-q(368);if(w<0){ER(i,'Šírka drážky Q219 je menšia ako priemer nástroja');return false}
      const zs=levels(top,bot,q(202));const reps=Math.max(1,Math.round(q(377)));const a0=q(376),len=q(248),stp=q(378);
      for(let r=0;r<reps;r++){const a=(a0+r*stp)*Math.PI/180,sw=len*Math.PI/180;
        const s0=[cx+rc*Math.cos(a),cy+rc*Math.sin(a)];add('cr',[[S.P.x,S.P.y,clr],[s0[0],s0[1],clr]]);
        for(const z of zs){add('c',arcSweep(cx,cy,rc,a,sw,z,z));if(w>0.01){add('c',arcSweep(cx,cy,rc+w,a,sw,z,z));add('c',arcSweep(cx,cy,rc-w,a+sw,-sw,z,z))}}
        add('cr',[seq[seq.length-1].p.slice(-1)[0],[s0[0],s0[1],clr2]])}}
    else if(n===258){
      const nc=Math.max(3,Math.round(q(572)));const half=Math.PI/nc;const rv=q(573)===1?q(571)/2:q(571)/2/Math.cos(half);
      const zs=levels(top,bot,q(202));const step=Math.max(0.1,q(370)*(R||1));const rot=q(224)*Math.PI/180;
      const poly=(r,z)=>{const p=[];for(let k=0;k<=nc;k++){const a=rot+k*2*half;p.push([x+r*Math.cos(a),y+r*Math.sin(a),z])}return p};
      const rmin=rv+(R+q(368))/Math.cos(half),rmax=Math.max(q(222)/2,rv)+R;
      for(const z of zs){let r=rmax,k=0;while(r>rmin&&k<60){add('c',poly(r,z));r-=step;k++}add('c',poly(rmin,z))}
      add('cr',[seq[seq.length-1].p.slice(-1)[0],[x,y,clr2]])}
    else if(n===232||n===230){
      const x0=q(225),y0=q(226),L=q(218),Wd=q(219);const zs=n===232?levels(q(227),q(386),q(202)):[q(227)];
      const step=n===232?Math.max(0.1,q(370)*(R||1)):Wd/Math.max(1,q(240)-1);
      const sx=L<0?-1:1,sy=Wd<0?-1:1,xa=x0-sx*R,xb=x0+L+sx*R,aw=Math.abs(Wd);// záporná dĺžka strany = smer (ako na TNC)
      add('cr',[[x,y,clr],[xa,y0,clr]]);
      for(const z of zs){const p=[];let off=0,k=0,dir=1;while(off<=aw+1e-6&&k<400){const yy=y0+sy*off;p.push([dir>0?xa:xb,yy,z],[dir>0?xb:xa,yy,z]);off+=step;dir=-dir;k++}if(p.length)add('c',p)}
      add('cr',[seq[seq.length-1].p.slice(-1)[0],[x0,y0,top+q(200)+(n===232?q(204):0)]])}
    else if(n===225){W(i,'Gravírovanie textu sa v simulácii nekreslí');return true}
    else if(n===208){const rr=Math.max(0,q(335)/2-R);const pitch=Math.abs(q(334))||1;const turns=Math.min(60,Math.ceil(Math.abs(bot-clr)/pitch));
      const p=arcSweep(x,y,rr,0,turns*2*Math.PI,clr,bot);p.unshift([x,y,clr]);add('c',p);add('c',circ(x,y,rr,bot));add('cr',[[x+rr,y,bot],[x,y,bot],[x,y,clr2]])}
    else if(n===251||n===256){
      const L=q(218),Wd=q(219),rot=q(224),pos=q(367);let cx=x,cy=y;
      if(n===251&&pos>0){const hl=L/2,hw=Wd/2;const o=[[0,0],[hl,hw],[-hl,hw],[-hl,-hw],[hl,-hw]][pos]||[0,0];const ra=rot*Math.PI/180;cx=x+o[0]*Math.cos(ra)-o[1]*Math.sin(ra);cy=y+o[0]*Math.sin(ra)+o[1]*Math.cos(ra)}
      const step=Math.max(0.1,q(370)*(R||1));const zs=levels(top,bot,q(202));const rc=q(220);
      for(const z of zs){const loops=[];
        if(n===251){const off=R+q(368);let a=L/2-off,b=Wd/2-off;if(a<=0||b<=0){ER(i,'Nástroj je väčší ako kapsa');break}
          let k=0;while(a>0&&b>0&&k<60){loops.push(rrect(cx,cy,2*a,2*b,Math.max(0,rc-(L/2-a)),rot,z));a-=step;b-=step;k++}loops.reverse()}
        else{const off=R+q(368);const maxA=Math.max(q(424),L)/2+R;let a=L/2+off,b=Wd/2+off,k=0;const base=[];while(a<=maxA+1e-6&&k<60){base.push(rrect(cx,cy,2*a,2*b,rc+(a-L/2),rot,z));a+=step;b+=step;k++}if(!base.length)base.push(rrect(cx,cy,L+2*off,Wd+2*off,rc+off,rot,z));loops.push(...base.reverse())}
        for(const lp of loops)add('c',lp)}
      add('cr',[seq[seq.length-1].p.slice(-1)[0],[cx,cy,clr2]])}
    else if(n===252||n===257){
      const zs=levels(top,bot,q(202));const step=Math.max(0.1,q(370)*(R||1));
      for(const z of zs){const rs=[];
        if(n===252){let r=q(223)/2-R-q(368);if(r<=0){ER(i,'Nástroj je väčší ako kapsa');break}let k=0;while(r>0&&k<80){rs.push(r);r-=step;k++}rs.reverse()}
        else{let r=Math.max(q(222),q(223))/2+R;const rmin=q(223)/2+R+q(368);let k=0;while(r>rmin&&k<80){rs.push(r);r-=step;k++}rs.push(rmin)}
        for(const r of rs)add('c',circ(x,y,r,z))}
      add('cr',[seq[seq.length-1].p.slice(-1)[0],[x,y,clr2]])}
    else if(n===253){const L=q(218),Wd=q(219),rot=q(374);const zs=levels(top,bot,q(202));
      if(Wd<2*R-1e-6)ER(i,'Šírka drážky Q219 je menšia ako priemer nástroja');else if(Wd<2*R+1e-6)W(i,'Šírka drážky = priemer nástroja: TNC vykoná len hrubovanie (frézovanie pozdĺžneho otvoru)');
      for(const z of zs){add('c',slot(x,y,Math.max(Wd,L-2*R),Math.max(0.01,Wd-2*R),rot,z))}
      add('cr',[seq[seq.length-1].p.slice(-1)[0],[x,y,clr2]])}
    else if(n===233){const L=q(218),Wd=q(219),ax=q(350);const step=Math.max(0.1,q(370)*(R||1));const zs=levels(q(227),q(386),q(202));
      const sx=L<0?-1:1,sy=Wd<0?-1:1,xa=x-sx*R,xb=x+L+sx*R,ya=y-sy*R,yb=y+Wd+sy*R;
      for(const z of zs){const p=[];if(ax!==2){let o=0,k=0,dir=1;while(o<=Math.abs(Wd)+1e-6&&k<400){const yy=y+sy*o;p.push([dir>0?xa:xb,yy,z],[dir>0?xb:xa,yy,z]);o+=step;dir=-dir;k++}}
        else{let o=0,k=0,dir=1;while(o<=Math.abs(L)+1e-6&&k<400){const xx=x+sx*o;p.push([xx,dir>0?ya:yb,z],[xx,dir>0?yb:ya,z]);o+=step;dir=-dir;k++}}
        if(p.length)add('c',p)}
      add('cr',[seq[seq.length-1].p.slice(-1)[0],[x,y,top+q(204)]])}
    else{return false}
    // pripoj do pohybov
    for(const s of seq){if(s.p.length<2)continue;push(s.k,s.p,i)}
    const endp=seq[seq.length-1].p.slice(-1)[0];S.P={x:endp[0],y:endp[1],z:endp[2]};return true
  }
  /* ---- SL cykly: kontúry z podprogramov ---- */
  function getContour(lbl,i){
    const a=labels[lbl];if(a===undefined)return null;const bl=[];
    for(let j=a+1;j<nodes.length;j++){if(nodes[j].t==='lbl'||nodes[j].t==='end')break;bl.push(j)}
    const first=bl.find(j=>nodes[j].t==='path'&&nodes[j].kw==='L');if(first===undefined){E(i,'Kontúra LBL '+lbl+' nezačína blokom L');return null}
    const fn=nodes[first];const rc=fn.rc||'R0';
    const pos='L '+['X','Y'].map(ax=>fn.c[ax]?(fn.c[ax].inc?'I':'')+ax+fn.c[ax].v:'').filter(Boolean).join(' ')+' Z'+(fn.c.Z&&!fn.c.Z.inc?fn.c.Z.v:'+0')+' R0 F1000';
    const sub=['BEGIN PGM SLC MM',pos,...bl.filter(j=>j!==first).map(j=>blocks[j].replace(/\bR[LR]\b/g,'R0')),'END PGM SLC MM'];
    let r;try{r=simulate(sub,toolTable,{Q,sub:1})}catch(e){return null}
    for(const m of r.msgs){const t='Kontúra LBL '+lbl+': '+m.m.replace(/\s*\(blok[^)]*\)/g,'');if(m.l==='e')E(i,t);else if(/^FK/.test(m.m))W(i,t)}
    const els=r.moves.filter(m=>m.i>=2&&m.k!=='r').map(m=>({pts:m.pts.map(p=>[p[0],p[1],0]),zz:m.pts.map(p=>p[2]),arc:m.arc}));
    if(!els.length){E(i,'Kontúra LBL '+lbl+' je prázdna');return null}
    let A=0;for(const e of els)for(let k=1;k<e.pts.length;k++){const p=e.pts[k-1],q2=e.pts[k];A+=p[0]*q2[1]-q2[0]*p[1]}
    const s0=els[0].pts[0],e0=els[els.length-1].pts.slice(-1)[0];
    return{els,rc,ccw:A>0,closed:hyp(s0[0]-e0[0],s0[1]-e0[1])<0.01}
  }
  function atZ(els,z){return els.map(e=>({pts:e.pts.map(p=>[p[0],p[1],z]),arc:e.arc}))}
  function loopPts(out){const p=[];for(const o of out)for(const q2 of o)p.push(q2);return p}
  function scanFill(poly,s,z){// riadkové vyplnenie uzavretého polygónu (párové priesečníky), zigzag
    let y0=Infinity,y1=-Infinity;for(const q of poly){y0=Math.min(y0,q[1]);y1=Math.max(y1,q[1])}
    if(!(y1-y0>1e-3))return[];const n=Math.max(1,Math.ceil((y1-y0)/s)),out=[];let dir=1;
    for(let k=0;k<n;k++){const y=y0+(k+0.5)*(y1-y0)/n,xs=[];
      for(let m=1;m<poly.length;m++){const p=poly[m-1],q=poly[m];if((p[1]<=y&&q[1]>y)||(q[1]<=y&&p[1]>y))xs.push(p[0]+(y-p[1])*(q[0]-p[0])/(q[1]-p[1]))}
      xs.sort((u,v)=>u-v);const segs=[];for(let m=0;m+1<xs.length;m+=2)if(xs[m+1]-xs[m]>1e-3)segs.push([xs[m],xs[m+1]]);
      if(dir<0)segs.reverse();for(const g of segs){const a=dir>0?g[0]:g[1],b=dir>0?g[1]:g[0];out.push([a,y,z],[b,y,z])}dir=-dir}
    return out}
  function area(p){let A=0;for(let k=1;k<p.length;k++)A+=p[k-1][0]*p[k][1]-p[k][0]*p[k-1][1];return A/2}
  function runSL(cyc,x,y,i){
    const n=cyc.n;const R=S.tR||0;const add=(k,p)=>{if(p.length>1)push(k,p,i)};
    const q=k=>qv(cyc,k);
    const d20=S.sl20?(k=>qv(S.sl20,k)):null;
    if(!S.sl14){E(i,'SL cyklus '+n+' bez CYCL DEF 14 (CONTOUR)');return true}
    if(n!==25&&n!==275&&n!==276&&!d20){E(i,'SL cyklus '+n+' vyžaduje CYCL DEF 20 CONTOUR DATA');return true}
    if(n===21){W(i,'Predvŕtanie (21) sa v simulácii nekreslí');return true}
    const C=S.sl14.map(l=>getContour(l,i)).filter(Boolean);if(!C.length)return true;
    let top,bot,step,clrZ,allow;
    if(n===25||n===276){top=q(5);bot=q(5)+q(1);step=q(10);clrZ=q(7);allow=q(3)}
    else if(n===275){top=q(203);bot=q(203)+q(201);step=q(202);clrZ=q(203)+q(204);allow=q(368)}
    else{top=d20(5);bot=d20(5)+d20(1);step=n===23?Math.abs(d20(1)):q(10);clrZ=d20(7);allow=n===24?q(14):d20(3)}
    if(bot>top)W(i,'Hĺbka frézovania je kladná');
    const zs=n===23?[bot]:levels(top,bot,step);
    // rýchloposuv len po bezpečnostnú vzdialenosť nad povrchom (Q5+Q6), ďalej ponorenie posuvom (ako TNC: Q11)
    const sc=d20?d20(6):n===275?q(200):0;const zPl=Math.min(clrZ,top+Math.max(0,sc));
    const go=(p)=>{const s0=p[0],zr=Math.max(s0[2],zPl);add('cr',[[S.P.x,S.P.y,S.P.z],[S.P.x,S.P.y,clrZ],[s0[0],s0[1],clrZ],[s0[0],s0[1],zr]]);add('c',zr>s0[2]+1e-9?[[s0[0],s0[1],zr]].concat(p):p);const e=p[p.length-1];S.P={x:e[0],y:e[1],z:e[2]}};
    if(n===276){const c=C[0];const sd=c.rc==='RL'?1:c.rc==='RR'?-1:0;
      const zz=[].concat(...c.els.map(e=>e.zz||[]));const has3=zz.some(z=>Math.abs(z-zz[0])>1e-6);
      if(!has3){W(i,'Cyklus 276: kontúra nemá súradnice Z – obrába sa ako cyklus 25')}
      // dráha v XY, výška Z z najbližšieho bodu kontúry (posunutá o zostávajúci prísuv)
      const segs=[];c.els.forEach(e=>{for(let k=1;k<e.pts.length;k++)segs.push([e.pts[k-1],e.pts[k],(e.zz||[])[k-1]||0,(e.zz||[])[k]||0])});
      const zAt=(x,y)=>{let bd=Infinity,bz=0;for(const[a,b,za,zb]of segs){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;let t=l?((x-a[0])*dx+(y-a[1])*dy)/l:0;t=Math.max(0,Math.min(1,t));const d=Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);if(d<bd){bd=d;bz=za+(zb-za)*t}}return bz};
      const offs=q(1)===0?[0]:levels(0,q(1),q(10)).map(z=>z-q(1));
      for(const o of offs){const r=offsetChain(atZ(c.els,0),sd*(R+allow),c.closed&&sd!==0);const pp=loopPts(r.out).map(p=>[p[0],p[1],(has3?zAt(p[0],p[1]):top+q(1))+(has3?o:0)]);
        go(has3?pp:pp.map(p=>[p[0],p[1],top+q(1)+o]));r.bad.forEach(()=>W(i,'Kontúrový ťah: nástroj je príliš veľký pre niektorý prvok'))}
      add('cr',[[S.P.x,S.P.y,S.P.z],[S.P.x,S.P.y,clrZ]]);S.P.z=clrZ;return true}
    if(n===25||n===275){const c=C[0];const sd=c.rc==='RL'?1:c.rc==='RR'?-1:0;
      for(const z of zs){const r=offsetChain(atZ(c.els,z),sd*(R+allow),c.closed&&sd!==0);go(loopPts(r.out));r.bad.forEach(()=>W(i,'Kontúrový ťah: nástroj je príliš veľký pre niektorý prvok'))}}
    else{
      const ovl=Math.max(0.1,(d20(2)||1)*(R||1));
      // ostrovy: zakázaná oblasť = ostrov rozšírený o R + prídavok; dráhy kapsy sa o ňu orežú (ako na TNC)
      const isPk=(c,k)=>c.rc==='RL'?c.ccw:c.rc==='RR'?!c.ccw:k===0;
      const isl=[];C.forEach((c,k)=>{if(isPk(c,k)||!c.closed)return;const din=c.ccw?1:-1;const r=offsetChain(atZ(c.els,0),-din*(R+allow-1e-3),true);const pp=loopPts(r.out);if(pp.length>2)isl.push(pp)});
      const inPoly=(x,y,P)=>{let o=false;for(let a=0,b=P.length-1;a<P.length;b=a++){const A=P[a],B=P[b];if((A[1]>y)!==(B[1]>y)&&x<(B[0]-A[0])*(y-A[1])/(B[1]-A[1])+A[0])o=!o}return o};
      const inIsl=(x,y)=>isl.some(P=>inPoly(x,y,P));
      // povolená oblasť kapsy = kapsa zmenšená o R + prídavok; obchádzka okolo ostrova blízko steny sa o ňu oreže (fréza tam nevojde)
      const pkA=[];C.forEach((c,k)=>{if(!isPk(c,k)||!c.closed)return;const din=c.ccw?1:-1;const r=offsetChain(atZ(c.els,0),din*(R+allow-1e-3),true);const pp=loopPts(r.out);if(pp.length>2&&!r.bad.length)pkA.push(pp)});
      const inPk=(x,y)=>!pkA.length||pkA.some(P=>inPoly(x,y,P));
      const clip=(lp,isle)=>{const polys=isle?isl.concat(pkA):isl;if(!polys.length)return[lp];const keep=isle?(x,y)=>inPk(x,y)&&!inIsl(x,y):(x,y)=>!inIsl(x,y);const out=[];let cur=[];
        for(let a=1;a<lp.length;a++){const A=lp[a-1],B=lp[a];const ts=[0,1];
          for(const P of polys)for(let u=0,v=P.length-1;u<P.length;v=u++){const C1=P[v],D=P[u];const rx=B[0]-A[0],ry=B[1]-A[1],sx=D[0]-C1[0],sy=D[1]-C1[1];const den=rx*sy-ry*sx;if(Math.abs(den)<1e-12)continue;
            const t=((C1[0]-A[0])*sy-(C1[1]-A[1])*sx)/den,w=((C1[0]-A[0])*ry-(C1[1]-A[1])*rx)/den;if(t>0&&t<1&&w>=0&&w<=1)ts.push(t)}
          ts.sort((x,y)=>x-y);
          for(let m=1;m<ts.length;m++){const t0=ts[m-1],t1=ts[m];if(t1-t0<1e-9)continue;const L=t=>[A[0]+(B[0]-A[0])*t,A[1]+(B[1]-A[1])*t,A[2]+(B[2]-A[2])*t];const M=L((t0+t1)/2);
            if(!keep(M[0],M[1])){if(cur.length>1)out.push(cur);cur=[]}else{if(!cur.length)cur.push(L(t0));cur.push(L(t1))}}}
        if(cur.length>1)out.push(cur);return out};
      C.forEach((c,k)=>{
        const pocket=c.rc==='RL'?c.ccw:c.rc==='RR'?!c.ccw:k===0;
        const din=c.ccw?1:-1;const side=pocket?din:-din;
        if(!c.closed)W(i,'Kontúra LBL '+S.sl14[k]+' nie je uzavretá');
        for(const z of zs){
          const base=R+allow;const loops=[];
          const r0=offsetChain(atZ(c.els,z),side*base,true);const p0=loopPts(r0.out);
          if(r0.bad.length){ER(i,'Nástroj je príliš veľký pre kontúru LBL '+S.sl14[k]);break}
          loops.push(p0);
          if(pocket&&n===22||pocket&&n===23){let dd=base+ovl,A0=Math.abs(area(p0)),sg=Math.sign(area(p0)),lastD=base;
            const tryD=d=>{const r1=offsetChain(atZ(c.els,z),side*d,true);if(r1.bad.length)return null;const p1=loopPts(r1.out);const a1=area(p1);
              if(Math.sign(a1)!==sg||Math.abs(a1)>=A0||Math.abs(a1)<1e-6)return null;return{p:p1,a:Math.abs(a1)}};
            let lastP=p0,fail=false;
            for(let m=0;m<120;m++){const t=tryD(dd);if(!t){fail=true;break}loops.push(t.p);lastP=t.p;A0=t.a;lastD=dd;dd+=ovl}
            if(fail){// posledný platný odstup nájdeme pozvoľna (delením intervalu), aby po ňom neostal ostrovček
              let lo=lastD,hi=dd,best=null;for(let q=0;q<10;q++){const mid=(lo+hi)/2;const t=tryD(mid);if(t){lo=mid;best=t}else hi=mid}
              if(best&&lo-lastD>0.5){loops.push(best.p);lastP=best.p}}
            // zvyšok vnútri poslednej slučky (kde sa už odstup nedá zmenšovať) sa vyberie riadkovaním, aby v strede nezostal ostrovček
            {const fp=scanFill(lastP,ovl,z);if(fp.length>1)loops.push(fp)}
            loops.reverse()}
          for(const lp of loops)for(const f of clip(lp,!pocket))go(f)}
      })}
    add('cr',[[S.P.x,S.P.y,S.P.z],[S.P.x,S.P.y,clrZ]]);S.P.z=clrZ;return true
  }
  /* ---- snímacie cykly: schematické pohyby sondy podľa menovitej geometrie ---- */
  function probeSim(n,i){
    const c={n:n.n,q:n.q};const g=k=>{if(n.q[k]!==undefined)return qv(c,k);const sv0=n.q['S'+k];if(sv0!==undefined){const m=/^"?\s*([+-]?[\d.]+)/.exec(sv0);if(m)return +m[1]}return qDef(n.n,k)};
    const r=S.tR>0?S.tR:1;const clrH=g(260);const sc=g(320)+2;const rad=Math.PI/180;
    const T=[];// {p:[x,y,z] bod na povrchu, d:[dx,dy,dz] smer snímania, o: objekt, arc}
    const dirQ=q=>{const a=Math.abs(Math.round(q))||1,sg=q<0?-1:1;return a===1?[sg,0,0]:a===2?[0,sg,0]:[0,0,sg]};
    const circle=(cx,cy,z,D,hole,num,a0,len,o)=>{num=Math.max(1,Math.round(num));const st=Math.abs(len)>=360-1e-9?len/num:(num>1?len/(num-1):0);
      for(let k=0;k<num;k++){const a=(a0+k*st)*rad,u=[Math.cos(a),Math.sin(a),0];T.push({p:[cx+D/2*u[0],cy+D/2*u[1],z],d:hole?u:[-u[0],-u[1],0],o,cc:[cx,cy],R:D/2,hole})}};
    let mode;// 'meas' = presuny vo výške merania, 'pt' = bezpečná výška pri každom bode, 'obj', 'cyc'
    const nn=n.n;
    if(nn<1000){mode=g(301)?'pt':'meas';
      if(nn===400){const ax=g(272)===2?[0,1,0]:[1,0,0],sg=g(267)<0?-1:1,d=[ax[0]*sg,ax[1]*sg,0],z=g(261);T.push({p:[g(263),g(264),z],d,o:0},{p:[g(265),g(266),z],d,o:0})}
      else if(nn===410||nn===411){const cx=g(321),cy=g(322),a=g(323)/2,b=g(324)/2,z=g(261),f=nn===410?1:-1;
        T.push({p:[cx-a,cy,z],d:[-f,0,0],o:0},{p:[cx,cy-b,z],d:[0,-f,0],o:0},{p:[cx+a,cy,z],d:[f,0,0],o:0},{p:[cx,cy+b,z],d:[0,f,0],o:0})}
      else if(nn===412||nn===413){const num=g(423)||4;const st=g(247)||360/num;circle(g(321),g(322),g(261),g(262),nn===412,num,g(325),st*num>=360-1e-9?360:st*(num-1),0);if(g(365)===1&&!g(301))mode='arc'}
      else if(nn===417){T.push({p:[g(263),g(264),g(294)],d:[0,0,-1],o:0})}
      if((nn>=410&&nn<=413)&&g(381)===1)T.push({p:[g(382),g(383),g(384)],d:[0,0,-1],o:1,up:true})}
    else{const m=g(1125);mode=m===2?'pt':m===1?'obj':m===0?'cyc':'none';
      const P1=[g(1100),g(1101),g(1102)],P2=[g(1103),g(1104),g(1105)],P3=[g(1106),g(1107),g(1108)];
      if(nn===1400)T.push({p:P1,d:dirQ(g(372)),o:0});
      else if(nn===1410){const d=dirQ(g(372));T.push({p:P1,d,o:0},{p:P2,d,o:0})}
      else if(nn===1420){const d=dirQ(g(372));T.push({p:P1,d,o:0},{p:P2,d,o:0},{p:P3,d,o:0})}
      else if(nn===1401)circle(P1[0],P1[1],P1[2],g(1116),g(1115)!==1,g(423),g(325),g(1119),0);
      else if(nn===1402){circle(P1[0],P1[1],P1[2],g(1116),false,g(423),g(325),g(1119),0);T.push({p:[P1[0],P1[1],P1[2]+g(1116)/2],d:[0,0,-1],o:0})}
      else if(nn===1404){const a=g(1114)*rad,v=[-Math.sin(a),Math.cos(a),0],w=g(1113)/2,slot=g(1115)!==1;
        for(const sg of[-1,1])T.push({p:[P1[0]+sg*w*v[0],P1[1]+sg*w*v[1],P1[2]],d:slot?[sg*v[0],sg*v[1],0]:[-sg*v[0],-sg*v[1],0],o:0})}
      else if(nn===1411){const t=g(1115);circle(P1[0],P1[1],P1[2],g(1116),t===0||t===2,g(423),g(325),g(1119),0);circle(P2[0],P2[1],P2[2],g(1117),t===0||t===3,g(423),g(325),g(1119),1)}
      else if(nn===1412||nn===1416){if(g(1139)!==3)W(i,'Snímanie v rovine YZ/ZX sa zobrazuje zjednodušene v XY');
        const line=(a,sg,d1,d2,o)=>{a*=rad;const u=[Math.cos(a),Math.sin(a)],pd=[Math.cos(a+sg*Math.PI/2),Math.sin(a+sg*Math.PI/2),0];for(const d of[d1,d2])T.push({p:[P1[0]+d*u[0],P1[1]+d*u[1],P1[2]],d:pd,o})};
        line(g(1130),g(1131)<0?-1:1,g(1132),g(1133),0);if(nn===1416)line(g(1134),g(1135)<0?-1:1,g(1136),g(1137),1)}}
    if(!T.length)return;
    if(!allKnown()){S.known={x:true,y:true,z:true};const s0=T[0];S.P={x:s0.p[0],y:s0.p[1],z:Math.max(clrH,s0.p[2]+20)}}
    const mv=(kind,a,b)=>{const m=push(kind,[a,b],i);if(m)m.probe=true;S.P={x:b[0],y:b[1],z:b[2]}};
    const cur=()=>[S.P.x,S.P.y,S.P.z];
    const up=z=>{if(S.P.z<z-1e-9)mv('pr',cur(),[S.P.x,S.P.y,z])};
    if(mode!=='none')up(clrH);
    T.forEach((t,k)=>{const ctr=[t.p[0]-t.d[0]*r,t.p[1]-t.d[1]*r,t.p[2]-t.d[2]*r];const st=[ctr[0]-t.d[0]*sc,ctr[1]-t.d[1]*sc,ctr[2]-t.d[2]*sc];
      const prev=T[k-1];const newObj=prev&&prev.o!==t.o;
      if(k>0&&(mode==='pt'||(mode==='obj'&&newObj)||t.up||prev.up))up(clrH);
      if(k>0&&mode==='arc'&&t.cc&&prev.cc&&S.P.z<=st[2]+1e-6){// presun po oblúku vo výške merania
        const R0=Math.hypot(S.P.x-t.cc[0],S.P.y-t.cc[1]);let a0=Math.atan2(S.P.y-t.cc[1],S.P.x-t.cc[0]),a1=Math.atan2(st[1]-t.cc[1],st[0]-t.cc[0]);if(a1<a0)a1+=2*Math.PI;
        const N=Math.max(2,Math.ceil((a1-a0)/(10*rad)));let p0=cur();for(let j=1;j<=N;j++){const a=a0+(a1-a0)*j/N;const p1=[t.cc[0]+R0*Math.cos(a),t.cc[1]+R0*Math.sin(a),st[2]];mv('pr',p0,p1);p0=p1}}
      else if(S.P.z>st[2]+1e-6){mv('pr',cur(),[st[0],st[1],S.P.z]);mv('pr',cur(),st)}
      else mv('pr',cur(),st);
      mv('p',cur(),ctr);mv('pr',cur(),st)});
    if(mode!=='none')up(clrH)
  }
  function callCycle(i,at){
    if(!S.cyc){E(i,'Volanie cyklu bez definície CYCL DEF');return}
    if(!S.tool&&S.tool!==0)W(i,'Volanie cyklu bez TOOL CALL');
    if(!S.spindle&&CY[S.cyc.n]&&S.cyc.n!==247)W(i,'Cyklus sa volá s vypnutým vretenom');
    if(S.rc!=='R0')E(i,'Cyklus sa volá s aktívnou korekciou '+S.rc+' – musí byť R0');
    S.cyc.called=true;const isSL=CY[S.cyc.n]&&CY[S.cyc.n].g==='sl';
    const selfPos=[230,232].includes(+S.cyc.n);// cyklus si sám nabehne na štartovací bod Q225/Q226
    if((isSL||selfPos)&&!allKnown()){if(selfPos&&!S.known.x){S.P.x=qv(S.cyc,225)||0;S.P.y=qv(S.cyc,226)||0}S.known={x:true,y:true,z:true};if(!isFinite(S.P.z))S.P.z=50;S.P.z=Math.max(S.P.z,isSL?50:S.P.z)}
    if(!allKnown()){W(i,'Poloha nástroja pred cyklom nie je známa');return}
    const p=at||S.P;if(!runCycle(S.cyc,p.x,p.y,i))W(i,'Cyklus '+S.cyc.n+' sa v simulácii neznázorňuje')
  }
  function patternCall(n,i){
    const c={n:n.n,q:n.q};const q=k=>qv(c,k);
    if(!S.cyc){E(i,'Vzor '+n.n+': najprv definujte obrábací cyklus (napr. 200)');return}
    const unk=!allKnown();if(unk)S.known={x:true,y:true,z:true};
    const pts=[];
    if(n.n===220){const cx=q(216),cy=q(217),r=q(244)/2,a0=q(245),a1=q(246),num=Math.max(1,Math.round(q(241)));let st=q(247);
      if(!st){const span=a1-a0;st=Math.abs(span)>=360-1e-9?span/num:(num>1?span/(num-1):0)}
      for(let k=0;k<num;k++){const a=(a0+st*k)*Math.PI/180;pts.push([cx+r*Math.cos(a),cy+r*Math.sin(a)])}}
    else if(n.n===224){let txt=String(n.q.S501||'').replace(/^"|"$/g,'');if(/%(?!%)/.test(txt))W(i,'DataMatrix: premenné %… (dátum, čas, počítadlo) sa v simulácii nahrádzajú ukážkovým textom');
      txt=txt.replace(/%time\d\d/g,'01.01.2026').replace(/%%/g,'%');if(!txt){E(i,'Cyklus 224: prázdny text QS501');return}
      const dm=dmEncode(txt);if(!dm){E(i,'Cyklus 224: text je pre simuláciu príliš dlhý');return}
      const cell=q(458)===2?q(459)/Math.max(1,dm.n-1):q(459);const x0=q(225),y0=q(226),a=q(224)*Math.PI/180;
      for(let r=0;r<dm.n;r++)for(let c=0;c<dm.n;c++)if(dm.m[r*dm.n+c]){const ux=c*cell,uy=(dm.n-1-r)*cell;pts.push([x0+ux*Math.cos(a)-uy*Math.sin(a),y0+ux*Math.sin(a)+uy*Math.cos(a)])}
      S.dm={i,n:dm.n,cell,pts:pts.length}}
    else{const x0=q(225),y0=q(226),dx=q(237),dy=q(238),nc=Math.max(1,Math.round(q(242))),nr=Math.max(1,Math.round(q(243))),a=q(224)*Math.PI/180;
      for(let r=0;r<nr;r++)for(let k=0;k<nc;k++){const kk=r%2?nc-1-k:k;const ux=kk*dx,uy=r*dy;pts.push([x0+ux*Math.cos(a)-uy*Math.sin(a),y0+ux*Math.sin(a)+uy*Math.cos(a)])}}
    if(unk&&pts.length)S.P={x:pts[0][0],y:pts[0][1],z:Math.max(isFinite(S.P.z)?S.P.z:0,q(203)+Math.max(q(200),q(204)))};
    S.cyc.called=true;const ovr={200:q(200),203:q(203),204:q(204)};
    const zSafe=q(203)+(q(301)?Math.max(q(204),q(200)):q(200));
    pts.forEach((pt,k)=>{
      const z=k===0?Math.max(S.P.z,q(203)+Math.max(q(200),q(204))):zSafe;
      push('cr',[[S.P.x,S.P.y,S.P.z],[S.P.x,S.P.y,z],[pt[0],pt[1],z]],i);S.P={x:pt[0],y:pt[1],z};
      runCycle(S.cyc,pt[0],pt[1],i,ovr);S.P.z=k===pts.length-1?q(203)+Math.max(q(200),q(204)):zSafe;
    })
  }
  /* ---- hlavná slučka ---- */
  let pc=0,steps=0;const stack=[];const rep={};let ended=false;
  while(pc<nodes.length&&steps<200000){
    steps++;let n=nodes[pc];const i=pc;let next=pc+1;
    if(fkAt[pc]){if(pc===fkAt[pc].a)fkRun(fkAt[pc]);n=fkN[pc]||(n.t==='fk'?{t:'comment',raw:n.raw}:n)}
    try{
    switch(n.t){
      case 'blk1':{const c=n.c;blk.min=[val(c.X?c.X.v:'+0',Q),val(c.Y?c.Y.v:'+0',Q),val(c.Z?c.Z.v:'+0',Q)];blk.ax=n.ax;break}
      case 'blk2':{if(!blk.min){E(i,'BLK FORM 0.2 bez 0.1');break}const c=n.c,mn=blk.min;const g=(a,k)=>c[a]?(c[a].inc?mn[k]+val(c[a].v,Q):val(c[a].v,Q)):mn[k];
        const mx=[g('X',0),g('Y',1),g('Z',2)];S.stock={min:mn.map((v,k)=>Math.min(v,mx[k])),max:mn.map((v,k)=>Math.max(v,mx[k]))};
        if(mx.some((v,k)=>v===mn[k]))E(i,'Polotovar má nulový rozmer');break}
      case 'tdef':{break}
      case 'tcall':{
        let id=n.tool.replace(/"/g,'');if(/^QS?\d+$/i.test(id))id=String(Q[id.toUpperCase()]||0);
        if(id===''){if(S.tool===null)E(i,'TOOL CALL bez čísla nástroja');}else S.tool=id;
        if(!n.ax&&id!=='')E(i,'TOOL CALL: chýba os nástroja (Z)');
        if(n.ax&&n.ax!=='Z')W(i,'Simulácia predpokladá os nástroja Z');
        let tt=toolTable.find(t=>String(t.t)===String(S.tool)||(t.name&&t.name===S.tool));
        const def=nodes.slice(0,i).reverse().find(x=>x.t==='tdef'&&x.tool.replace(/"/g,'')===String(S.tool));
        const tn=(v,k)=>{const x=numOr(v);if(x!==null&&isNaN(x))E(i,'Tabuľka nástrojov T'+S.tool+': neplatné číslo '+(k||'')+' „'+v+'“');return x||0};
        const rT=tt?numOr(tt.r):null;if(tt&&rT!==null&&isNaN(rT))tn(tt.r,'R');
        let R=tt?(rT===null?NaN:rT+tn(tt.dr,'DR')):(def&&def.R?+def.R:NaN);S.tRguess=false;if(isNaN(R)){R=5;S.tRguess=true;W(i,tt?'Nástroj '+S.tool+' nemá v tabuľke nástrojov platný polomer R – simulácia použije R5':'Nástroj '+S.tool+' nie je v tabuľke nástrojov – simulácia použije R5')}
        if(n.DR)R+=val(sv(n.DR),Q)||0;S.tR=R;
        const r2T=tt?tn(tt.r2,'R2'):0;let R2=tt?(r2T+(r2T>0?tn(tt.dr2,'DR2'):0)):(def&&def.R2?+def.R2:0);if(n.DR2)R2+=val(sv(n.DR2),Q)||0;
        if(R2<0)R2=0;if(R2>R+1e-9&&R>0){W(i,'Rádius rohu R2 ('+fnum(R2)+') je väčší ako polomer R – simulácia použije R2 = R');R2=R}S.tR2=R2;
        S.tCone=0;{const ang=tt?tn(tt.a,'T-ANGLE'):0;if(ang>0&&ang<180)S.tCone=1/Math.tan(ang*Math.PI/360)}// uhol hrotu (zahlbovač/navrtávač) -> kužeľový model
        if(n.F){const f=val(sv(n.F),Q);if(!isNaN(f))S.F=f}
        if(n.S&&!(val(sv(n.S),Q)>0))E(i,'Otáčky S musia byť kladné');
        S.spindle=false;
        tools.push({i,id:S.tool,R,R2,name:tt?tt.name:'',S:n.S,F:n.F});break}
      case 'path':{
        if(n.fkcc)S.cc=n.fkcc.slice();
        const pre=mfun(n,i,true);
        if(n.rc)S.rc=n.rc;
        if(n.kw==='RND'||n.kw==='CHF'){
          const v=n.kw==='RND'?Math.abs(val(n.rad||'+0',Q)):Math.abs(val(sv(n.len||'0'),Q));
          if(!(v>0))E(i,n.kw+': chýba hodnota');
          const lastMv=moves[moves.length-1];if(!lastMv||lastMv.k==='r'||lastMv.k==='cr')E(i,n.kw+' musí nasledovať po prvku kontúry s posuvom');
          let F=S.F;if(n.f&&n.f!=='MAX'){const f=val(sv(n.f),Q);if(!isNaN(f))F=f}
          S.pend={t:n.kw,v,i,mv:lastMv,F};break}
        if(n.kw==='CC'){const t=target(n,i);if(!n.c.X&&!n.c.Y){S.cc=[S.P.x,S.P.y]}else S.cc=[t.x,t.y];break}
        let kind=feedOf(n,i);let mv=null;
        if(n.kw==='L'&&(n.m.includes(91)||n.m.includes(92))){const mk='M'+(n.m.includes(91)?91:92);W(i,mk+': súradnice stroja – simulácia tento pohyb vynechá');
          // zásada z praxe: vysoký odjazd v súradniciach obrobku tesne pred M91/M92 = upozornenie (hranica 100 mm nad polotovarom je predpoklad)
          const lm=moves[moves.length-1],ln=lm&&nodes[lm.i];
          if(lm&&lm.k==='r'&&ln&&ln.t==='path'&&ln.kw==='L'&&ln.c.Z&&!ln.c.X&&!ln.c.Y&&S.stock&&lm.pts[lm.pts.length-1][2]>=S.stock.max[2]+100)
            onceMsg(W,lm.i,'m91odjazd','Odjazd Z'+sgn(lm.pts[lm.pts.length-1][2])+' v súradniciach obrobku tesne pred pohybom '+mk+' (blok '+i+'): pri vysoko položenom nulovom bode hrozí softvérový koncový spínač Z+ (stroj zastaví s chybou). Bezpečnejší odjazd je v súradniciach stroja, napr. L Z… R0 FMAX '+mk+' (hodnota podľa stroja).');
          break}
        if(n.kw==='L'){const t=target(n,i);if(n.c.A||n.c.B||n.c.C)W(i,'Rotačné osi A/B/C sa v simulácii nezobrazujú');
          mv=lineTo(t,i,kind==='r'?'r':'f')}
        else if(n.kw==='LP'){if(!S.cc){E(i,'LP bez pólu CC');break}
          const pr=n.c.PR?(n.c.PR.inc?hyp(S.P.x-S.cc[0],S.P.y-S.cc[1])+val(n.c.PR.v,Q):val(n.c.PR.v,Q)):hyp(S.P.x-S.cc[0],S.P.y-S.cc[1]);
          const pa0=Math.atan2(S.P.y-S.cc[1],S.P.x-S.cc[0])*180/Math.PI;const pa=n.c.PA?(n.c.PA.inc?pa0+val(n.c.PA.v,Q):val(n.c.PA.v,Q)):pa0;
          const t=target(n,i);t.x=S.cc[0]+pr*Math.cos(pa*Math.PI/180);t.y=S.cc[1]+pr*Math.sin(pa*Math.PI/180);t.kx=t.ky=true;mv=lineTo(t,i,kind==='r'?'r':'f')}
        else if(n.kw==='C'||n.kw==='CP'){
          if(!S.cc){E(i,n.kw+' bez stredu kruhu CC');break}
          let t=target(n,i);const ccw=n.dr!=='-';let full=false;
          if(n.kw==='CP'){const r=hyp(S.P.x-S.cc[0],S.P.y-S.cc[1]);const a0=Math.atan2(S.P.y-S.cc[1],S.P.x-S.cc[0]);const ipa=n.c.PA?val(n.c.PA.v,Q):0;
            const a=n.c.PA&&n.c.PA.inc?a0+ipa*Math.PI/180:(ipa*Math.PI/180);let sw=n.c.PA&&n.c.PA.inc?ipa*Math.PI/180:(a-a0);
            const pts=arcSweep(S.cc[0],S.cc[1],r,a0,sw,S.P.z,t.z);mv=push(kind==='r'?'r':'f',pts,i);const e=pts[pts.length-1];S.P={x:e[0],y:e[1],z:e[2]};
            const tg=sw>0?left(norm(e[0]-S.cc[0],e[1]-S.cc[1])):right(norm(e[0]-S.cc[0],e[1]-S.cc[1]));S.lastDir=tg}
          else{
            const r0=hyp(S.P.x-S.cc[0],S.P.y-S.cc[1]),r1=hyp(t.x-S.cc[0],t.y-S.cc[1]);
            if(Math.abs(r0-r1)>0.016)E(i,'Koncový bod nie je na kružnici okolo CC (rozdiel '+fnum(Math.abs(r0-r1))+')');
            full=hyp(t.x-S.P.x,t.y-S.P.y)<1e-6;
            const pts=arcPts(S.cc[0],S.cc[1],S.P.x,S.P.y,t.x,t.y,ccw,S.P.z,t.z,full);mv=push(kind==='r'?'r':'f',pts,i);
            S.P={x:t.x,y:t.y,z:t.z};const e=pts[pts.length-1];S.lastDir=ccw?left(norm(e[0]-S.cc[0],e[1]-S.cc[1])):right(norm(e[0]-S.cc[0],e[1]-S.cc[1]))}
        }
        else if(n.kw==='CR'){const t=target(n,i);const r=val(n.rad||'+0',Q);const ccw=n.dr!=='-';
          const dx=t.x-S.P.x,dy=t.y-S.P.y,ch=hyp(dx,dy);
          if(ch<1e-9){E(i,'CR: koncový bod = počiatočný bod');break}
          if(Math.abs(r)*2<ch-1e-6){E(i,'CR: polomer je príliš malý pre danú tetivu');break}
          const h=Math.sqrt(Math.max(0,r*r-ch*ch/4));const L=left(norm(dx,dy));let s=(ccw?1:-1)*(r>0?1:-1);
          const cx=S.P.x+dx/2+L[0]*h*s,cy=S.P.y+dy/2+L[1]*h*s;
          const pts=arcPts(cx,cy,S.P.x,S.P.y,t.x,t.y,ccw,S.P.z,t.z);mv=push(kind==='r'?'r':'f',pts,i);S.P={x:t.x,y:t.y,z:t.z};
          S.lastDir=ccw?left(norm(t.x-cx,t.y-cy)):right(norm(t.x-cx,t.y-cy))}
        else if(n.kw==='CT'){const t=target(n,i);const d=S.lastDir;if(!d){E(i,'CT bez predchádzajúceho prvku kontúry');mv=lineTo(t,i,'f');break}
          const nn=left(d);const dd=[S.P.x-t.x,S.P.y-t.y];const den=2*(nn[0]*dd[0]+nn[1]*dd[1]);
          if(Math.abs(den)<1e-9){mv=lineTo(t,i,'f')}else{const k=-(dd[0]*dd[0]+dd[1]*dd[1])/den;const cx=S.P.x+nn[0]*k,cy=S.P.y+nn[1]*k;const ccw=k>0;
            const pts=arcPts(cx,cy,S.P.x,S.P.y,t.x,t.y,ccw,S.P.z,t.z);mv=push(kind==='r'?'r':'f',pts,i);S.P={x:t.x,y:t.y,z:t.z};S.lastDir=ccw?left(norm(t.x-cx,t.y-cy)):right(norm(t.x-cx,t.y-cy))}}
        if(mv&&S.pend)applyPend(mv,i);else if(S.pend&&n.kw!=='CC'){/* čaká */}
        if(S.m89&&n.kw==='L'&&!n.m.includes(99)&&!n.m.includes(89))callCycle(i);
        if(mfun(n,i,false)==='end')ended=true;
        break}
      case 'appr':appr(n,i);break;
      case 'cycdef':{
        if(!CY[n.n])break;
        qGlob(n);
        if(n.probe||CY[n.n].g==='probe'){if(S.rc!=='R0')E(i,'Snímací cyklus s aktívnou korekciou '+S.rc);if(CY[n.n].g==='probe'&&n.probe)probeSim(n,i);break}
        if(CY[n.n].g==='pat'){patternCall(n,i);break}
        if(n.n===20){S.sl20={n:20,q:n.q};break}
        if(n.n===270){S.sl270={n:270,q:n.q};break}
        if(CY[n.n].def)break;
        if(S.cyc&&!S.cyc.called&&!S.cyc.warned)W(S.cyc.i,'Cyklus '+S.cyc.n+' je definovaný, ale nebol zavolaný (CYCL CALL / M99)');
        S.cyc={n:n.n,q:n.q,i};S.m89=false;break}
      case 'oldcyc':{
        const r=n.rest;let m;
        if(n.n===7&&n.sub>0){retrans(()=>{for(const t of r.split(/\s+/).filter(Boolean)){if((m=/^(I?)([XYZ])(.+)$/.exec(t))){const k='d'+m[2].toLowerCase();const v=val(m[3],Q);S.tr[k]=m[1]?S.tr[k]+v:v}}})}
        if(n.n===8&&n.sub===1){retrans(()=>{S.tr.mx=/\bX\b/.test(r)?-1:1;S.tr.my=/\bY\b/.test(r)?-1:1;S.tr.mz=/\bZ\b/.test(r)?-1:1})}
        if(n.n===10&&n.sub===1){m=/(I?)ROT\s*([+-]?.+)$/.exec(r);if(m)retrans(()=>{const v=val(sv(m[2]),Q);S.tr.rot=m[1]?S.tr.rot+v:v})}
        if(n.n===11&&n.sub===1){m=/SCL\s*([+-]?[\d.]+|Q\d+)/.exec(r);if(m)retrans(()=>{S.tr.scl=val(sv(m[1]),Q)||1})}
        if(n.n===26&&n.sub===1){retrans(()=>{for(const a of['X','Y','Z']){const k=new RegExp('\\b'+a+'\\s*([\\d.]+)').exec(r);S.tr['s'+a.toLowerCase()]=k?(+k[1]||1):1}});if(/CC[XYZ]/.test(r)&&!/CC[XYZ][+-]?0(\s|$)/.test(r))W(i,'Stred zmeny mierky CCX/CCY sa v simulácii neuvažuje')}
        if(n.n===14&&n.sub===1){m=/^(?:CONTOUR\s*LABEL|KONTUR\s*-?\s*LABEL|LBL\s+OBRYSU|LBL\s+KONTURY|LABEL|LBL)\s*(.*)$/.exec(r.trim());if(!m||!m[1].trim())E(i,'CYCL DEF 14.1: chýba CONTOUR LABEL');else{S.sl14=m[1].split('/').map(x=>x.trim().replace(/"/g,'')).filter(Boolean);for(const l of S.sl14)if(labels[l]===undefined)E(i,'Kontúra LBL '+l+' neexistuje')}}
        if(n.n===19&&n.sub===1)W(i,'Naklopenie roviny (cyklus 19) sa v simulácii nezobrazuje');
        if(n.n===12&&n.sub===1)W(i,'PGM CALL – volaný program sa nesimuluje');
        if(!OLD[n.n])W(i,'Cyklus '+n.n+' sa nesimuluje');
        break}
      case 'trans':{retrans(()=>{if(n.mode==='RESET'){S.tr.dx=S.tr.dy=S.tr.dz=0}else{for(const [a,k] of [['X','dx'],['Y','dy'],['Z','dz']]){const c=n.c[a];if(c){const v=val(c.v,Q);S.tr[k]=c.inc?S.tr[k]+v:v}}}});break}
      case 'ccall':case 'ccallpos':{
        mfun(n,i,true);
        if(n.t==='ccallpos'){const t=target(n,i);const z=S.P.z;lineTo({x:t.x,y:t.y,z:Math.max(z,t.z)},i,'r');callCycle(i,{x:t.x,y:t.y,z:t.z})}
        else callCycle(i);
        if(mfun(n,i,false)==='end')ended=true;break}
      case 'patdef':{S.patMissing=false;n.bad.forEach(b=>E(i,'PATTERN DEF: neznámy údaj „'+b+'“'));if(!n.items.length)E(i,'PATTERN DEF bez definície vzoru');
        const P0=patPoints(n.items,Q);S.pat=P0;S.patI=i;break}
      case 'ccallpat':{mfun(n,i,true);
        if(!S.pat){if(!S.patMissing)E(i,'CYCL CALL PAT bez PATTERN DEF alebo SEL PATTERN');break}
        if(!S.cyc){E(i,'CYCL CALL PAT bez definície CYCL DEF');break}
        if(S.rc!=='R0')E(i,'Cyklus sa volá s aktívnou korekciou '+S.rc+' – musí byť R0');
        if(!S.spindle)W(i,'Cyklus sa volá s vypnutým vretenom');
        if(!allKnown()){S.known={x:true,y:true,z:true};S.P={x:S.pat[0]?S.pat[0].x:0,y:S.pat[0]?S.pat[0].y:0,z:isFinite(S.P.z)?S.P.z:50}}
        S.cyc.called=true;const cq=k=>qv(S.cyc,k);const has203=CY[S.cyc.n]&&CY[S.cyc.n].q.includes(203);
        S.pat.forEach((pt,k)=>{const top=(has203?cq(203):0)+pt.z;const ovr={203:top};const clr=top+Math.max(cq(200)||0,cq(204)||0);
          const z=Math.max(S.P.z,clr);push('cr',[[S.P.x,S.P.y,S.P.z],[S.P.x,S.P.y,z],[pt.x,pt.y,z]],i);S.P={x:pt.x,y:pt.y,z};
          if(!runCycle(S.cyc,pt.x,pt.y,i,ovr)&&k===0)W(i,'Cyklus '+S.cyc.n+' sa v simulácii neznázorňuje');S.P.z=Math.max(S.P.z,clr)});
        if(mfun(n,i,false)==='end')ended=true;break}
      case 'misc':{if(n.m&&n.m.length){mfun(n,i,true);if(mfun(n,i,false)==='end')ended=true}break}
      case 'lbl':{if(n.lbl==='0'){if(stack.length){next=stack.pop()}else{/* koniec podprogramu bez volania */}}break}
      case 'call':{
        if(n.lbl==='0')break;const tgt=labels[n.lbl];if(tgt===undefined)break;
        if(n.rep>0&&tgt<i){if(rep[i]===undefined)rep[i]=n.rep;if(rep[i]>0){rep[i]--;next=tgt+1}else{delete rep[i]}}
        else{if(stack.length>19){E(i,'Príliš hlboké vnáranie podprogramov');ended=true;break}stack.push(i+1);next=tgt+1}
        break}
      case 'qset':{Q[n.q]=evalExpr(n.expr,Q);break}
      case 'fn':{
        const b=n.body.toUpperCase();let m;
        if(n.fn>=9&&n.fn<=12){m=/^IF\s*(\S+)\s*(EQU|NE|GT|LT)\s*(\S+)\s*GOTO\s*LBL\s*"?([^"\s]+)"?/.exec(b);if(!m){E(i,'Chybný podmienený skok');break}
          const a=val(sv(m[1]),Q),c=val(sv(m[3]),Q);const ok={EQU:a===c,NE:a!==c,GT:a>c,LT:a<c}[m[2]];
          if(ok){if(labels[m[4]]===undefined){E(i,'Návestie '+m[4]+' neexistuje');break}next=labels[m[4]]+1}break}
        m=/^(QL?R?\d+)\s*=\s*(.*)$/.exec(b);if(!m){if(n.fn===14){E(i,'FN 14: chybové hlásenie programu');ended=true}break}
        const lhs=m[1],r=m[2].trim();let v;
        const two=(op)=>{const k=r.split(op);return[val(sv(k[0]),Q),val(sv(k.slice(1).join(op).trim()),Q)]};
        switch(n.fn){
          case 0:v=val(sv(r),Q);break;
          case 1:{const k=r.match(/^(\S+)\s*\+\s*(\S+)$/);v=val(sv(k[1]),Q)+val(sv(k[2]),Q);break}
          case 2:{const k=r.match(/^(\S+)\s*-\s*(\S+)$/);v=val(sv(k[1]),Q)-val(sv(k[2]),Q);break}
          case 3:{const k=r.match(/^(\S+)\s*\*\s*(\S+)$/);v=val(sv(k[1]),Q)*val(sv(k[2]),Q);break}
          case 4:{const k=two('DIV');if(k[1]===0)throw new Error('delenie nulou');v=k[0]/k[1];break}
          case 5:{v=Math.sqrt(val(sv(r.replace('SQRT','')),Q));break}
          case 6:{v=FNS.SIN(val(sv(r.replace('SIN','')),Q));break}
          case 7:{v=FNS.COS(val(sv(r.replace('COS','')),Q));break}
          case 8:{const k=two('LEN');v=hyp(k[0],k[1]);break}
          case 13:{const k=two('ANG');v=Math.atan2(k[0],k[1])*180/Math.PI;break}
          default:W(i,'FN '+n.fn+' sa nesimuluje')}
        if(v!==undefined){if(isNaN(v))E(i,'Výsledok nie je číslo');else Q[lhs]=v}
        break}
      case 'stop':{if(mfun(n,i,false)==='end')ended=true;break}
      case 'plane':{if(!n.reset){S.plane=true;W(i,'Naklopenie roviny (PLANE) sa v simulácii nezobrazuje')}else S.plane=false;break}
      case 'callpgm':W(i,'CALL PGM – volaný program sa nesimuluje');break;
      case 'selpat':{const tb=(opt&&opt.pnt||{})[n.base];S.patI=i;
        if(!tb){S.pat=null;S.patMissing=true;W(i,'Tabuľka bodov '+n.base+'.PNT nie je v aplikácii – pridajte ju v menu → Tabuľky bodov');break}
        S.patMissing=false;S.pat=[];// prázdna alebo neplatná súradnica nie je 0 – bod sa vynechá a ohlási
        tb.rows.forEach((r,k)=>{if(/^Y/i.test(String(r.fade||'')))return;const p={};let ok=true;for(const a of['x','y','z']){const v=numOr(r[a]);if(v===null){ok=false;W(i,'Tabuľka bodov '+n.base+'.PNT, bod '+k+': chýba '+a.toUpperCase()+' – simulácia bod vynechá')}else if(isNaN(v)){ok=false;E(i,'Tabuľka bodov '+n.base+'.PNT, bod '+k+': neplatné číslo '+a.toUpperCase()+' „'+r[a]+'“')}else p[a]=v}if(ok)S.pat.push(p)});
        if(!S.pat.length)W(i,'Tabuľka bodov '+n.base+'.PNT neobsahuje žiadne aktívne body');break}
      case 'end':ended=true;break;
    }
    }catch(e){E(i,e.message||String(e))}
    if(ended)break;
    pc=next
  }
  if(steps>=200000)E(pc,'Program sa pravdepodobne zacyklil (nekonečná slučka)');
  if(S.cyc&&!S.cyc.called)W(S.cyc.i,'Cyklus '+S.cyc.n+' je definovaný, ale nebol zavolaný (CYCL CALL / M99)');
  if(S.pend)W(S.pend.i,S.pend.t+' nemá nasledujúci prvok kontúry');
  // dedup + zoradenie
  if(!opt.sub)compensate(moves,W);
  const seen=new Set();const out=msgs.filter(m=>{const k=m.i+m.l+m.m;if(seen.has(k))return false;seen.add(k);return true}).sort((a,b)=>a.i-b.i);
  for(const mv of moves)mv.dpts=mv.cpts||mv.pts;
  // štatistiky
  let lf=0,lr=0,tf=0;let zmin=Infinity;for(const mv of moves){let l=0;for(let k=1;k<mv.dpts.length;k++){const a=mv.dpts[k-1],b=mv.dpts[k];l+=Math.sqrt((b[0]-a[0])**2+(b[1]-a[1])**2+(b[2]-a[2])**2);if(!mv.probe)zmin=Math.min(zmin,b[2])}
    mv.len=l;if(mv.k==='r'||mv.k==='cr'||mv.k==='pr')lr+=l;else if(mv.k==='p')tf+=l/300;else{lf+=l;tf+=l/(mv.F>0?mv.F:500)}}
  const time=tf+lr/10000+tools.length*(6/60);
  return {nodes,moves,msgs:out,stock:S.stock,tools,stats:{lf,lr,time,zmin},Q}
}

/* export pre TNC: ASCII bez diakritiky, CRLF */
function toAscii(t){return t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[–—]/g,'-').replace(/[„“”]/g,'"').replace(/[^\x09\x0a\x0d\x20-\x7e]/g,'?')}
function exportFile(blocks){return toAscii(exportText(blocks)).replace(/\r?\n/g,'\r\n')}
/* úber materiálu do výškovej mapy: nástroj s polomerom R a rádiusom rohu R2 (0 = valcová, R2=R guľová)
   hm={nx,ny,x0,y0,hx,hy,bot,top,z:Float32Array}; vracia [i0,i1,j0,j1] zmenenej oblasti alebo null */
function hmStamp(hm,a,b,R,R2,cone){if(!(R>0)||Math.min(a[2],b[2])>=hm.top-1e-6)return null;cone=cone>0?cone:0;if(cone)R2=R;R2=Math.max(0,Math.min(R2||0,R));const rc=R-R2;
  const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],L2=dx*dx+dy*dy,RR=R*R,rc2=rc*rc;
  // valcová fréza: hrana sa vyhladzuje podielom pokrytia bunky (výška uzla = top − pokrytie·(top − dno)), takže stena leží presne, nie po mriežke
  const hh=Math.max(hm.hx,hm.hy),aa=R2===0,top=hm.top,Rx=(aa||hm.ox)?R+hh:R;
  const i0=Math.max(0,Math.ceil((Math.min(a[0],b[0])-Rx-hm.x0)/hm.hx)),i1=Math.min(hm.nx,Math.floor((Math.max(a[0],b[0])+Rx-hm.x0)/hm.hx));
  const j0=Math.max(0,Math.ceil((Math.min(a[1],b[1])-Rx-hm.y0)/hm.hy)),j1=Math.min(hm.ny,Math.floor((Math.max(a[1],b[1])+Rx-hm.y0)/hm.hy));
  if(i0>i1||j0>j1)return null;let hit=false;const Z=hm.z,bot=hm.bot,nx1=hm.nx+1;
  // výška spodnej plochy nástroja nad hrotom vo vzdialenosti d od osi
  // presná hrana pre kužeľ/guľu: uzol mimo záberu blízko okraja sa posunie na priesečník plášťa nástroja s jeho výškou
  const snapOut=(k,px,py,dm,za)=>{if(!hm.ox||aa||dm<1e-9||(hm.own&&hm.own[k]===hm.oid&&hm.oid))return;// plochu, ktorú už tvaroval tento nástroj, neposúvať (inak rebrá na spojoch úsekov)
const h=Z[k]-za;if(h<=1e-6)return;let db;
    if(cone)db=Math.min(R,h/cone);else{if(h>=R2)db=R;else db=rc+Math.sqrt(Math.max(0,R2*R2-(R2-h)*(R2-h)))}
    if(db<1e-6||dm<db-1e-6||dm>db+0.8*hh)return;const s=dm-db;if(hm.sd[k]<=s)return;const f=(db-dm)/dm;hm.ox[k]=px*f;hm.oy[k]=py*f;hm.sd[k]=s;hm.sf[k]=0;hit=true};
  const prof=cone?(d=>d*cone):(d=>d<=rc?0:R2-Math.sqrt(Math.max(0,R2*R2-(d-rc)*(d-rc))));// kužeľ: výška plášťa nad hrotom = d·cone
  for(let j=j0;j<=j1;j++){const ey=hm.y0+j*hm.hy-a[1];for(let i=i0;i<=i1;i++){const ex=hm.x0+i*hm.hx-a[0];let z=Infinity;
    if(L2<1e-12){const d2=ex*ex+ey*ey;const za0=Math.min(a[2],b[2]);if(!aa&&hm.ox){const d=Math.sqrt(d2),k0=j*nx1+i,zz=za0+(d<=R?prof(d):Infinity);if(zz>=Z[k0]-1e-9){snapOut(k0,ex,ey,d,za0);continue}}if(d2>RR&&!aa)continue;z=za0+(R2>0&&d2<=RR?prof(Math.sqrt(d2)):0)}
    else{const ed=ex*dx+ey*dy,ee=ex*ex+ey*ey;
      // plochá časť (polomer rc): najnižší bod intervalu, kde je bod pod plochým čelom
      if(rc>0){const dis=ed*ed-L2*(ee-rc2);if(dis>=0){const sq=Math.sqrt(dis);let t0=(ed-sq)/L2,t1=(ed+sq)/L2;if(t1>=0&&t0<=1){t0=Math.max(0,t0);t1=Math.min(1,t1);z=a[2]+dz*(dz>0?t0:t1)}}}
      if(R2>0){// zaoblená časť: najbližší bod osi dráhy
        let t=ed/L2;t=t<0?0:t>1?1:t;const px=ex-t*dx,py=ey-t*dy,d2=px*px+py*py;if(d2<=RR){const zz=a[2]+dz*t+prof(Math.sqrt(d2));if(zz<z)z=zz}}
      if(!aa&&hm.ox){let t=ed/L2;t=t<0?0:t>1?1:t;const px=ex-t*dx,py=ey-t*dy,k0=j*nx1+i;if(z>=Z[k0]-1e-9){snapOut(k0,px,py,Math.sqrt(px*px+py*py),a[2]+dz*t);continue}}
      if(z===Infinity&&!aa)continue}
    let cv=1;
    if(aa){let t=L2<1e-12?0:(ex*dx+ey*dy)/L2;t=t<0?0:t>1?1:t;const px=ex-t*dx,py=ey-t*dy,dm=Math.sqrt(px*px+py*py);
      if(dm>R+0.5*hh)continue;cv=(R-dm)/hh+0.5;if(cv>=1)cv=1;else if(cv<0.02)continue;if(z===Infinity)z=a[2]+dz*t}
    if(z<bot)z=bot;const k=j*nx1+i;
    if(hm.ox&&aa){// presná hrana: uzol pri stene sa posunie na skutočný obrys (vzdialenosť R od osi), výška ostáva – stena nesleduje mriežku
      let t=L2<1e-12?0:(ex*dx+ey*dy)/L2;t=t<0?0:t>1?1:t;const px=ex-t*dx,py=ey-t*dy,dm=Math.sqrt(px*px+py*py);
      if(dm<R-0.6*hh){if(z<Z[k]-1e-3)hm.fi[k]=-Infinity;if(z<Z[k]-1e-9){Z[k]=z;if(hm.own)hm.own[k]=hm.oid;hit=true}if(z>Z[k]+1e-3)continue;
        // spodný okraj steny: uzol dna do 1,6 bunky od okraja sa posunie tesne k stene, takže stena je zvislá a hrana farby ide po obryse
        const ins=R-dm;if(hm.sd[k]!==Infinity||ins>hm.fi[k]){hm.sd[k]=Infinity;hm.sf[k]=0;if(ins>hm.fi[k])hm.fi[k]=ins;
          if(hm.fi[k]===ins&&ins<1.6*hh&&dm>1e-9){const f=(R-0.12*hh-dm)/dm;hm.ox[k]=px*f;hm.oy[k]=py*f}else if(hm.fi[k]>=1.6*hh){hm.ox[k]=0;hm.oy[k]=0}hit=true}}
      else if(dm<R+0.8*hh&&dm>1e-9&&z<Z[k]-1e-3){const s=dm-R;// rozhoduje najbližšia dráha (najmenšie dm−R): pri zjednotení rezov je to skutočný okraj
        if(!(hm.sd[k]<=s)){const f=(R-dm)/dm;hm.ox[k]=px*f;hm.oy[k]=py*f;hm.sd[k]=s;hm.sf[k]=1;if(hm.own&&!hm.own[k])hm.own[k]=hm.oid;hit=true}}
      continue}
    if(cv<1)z=top-cv*(top-z);if(z<Z[k]-1e-9){Z[k]=z;if(hm.own)hm.own[k]=hm.oid;if(hm.ox&&(aa||!hm.sf[k])){hm.ox[k]=0;hm.oy[k]=0;hm.sd[k]=Infinity;hm.fi[k]=Infinity;hm.sf[k]=0}hit=true}}}// kužeľ/guľa: posun hrany ostáva (skosenie okraja nevracia vrchol do mriežky)
  return hit?[i0,i1,j0,j1]:null}

/* --- tabuľka nástrojov: import TOOL.T (HEIDENHAIN), CSV / text z Excelu; export TOOL.T --- */
const TCOL={T:'t',NR:'t',NUMBER:'t',TOOL:'t','Č':'t','ČÍSLO':'t',CISLO:'t',NAME:'name',NAZOV:'name','NÁZOV':'name',L:'l',R:'r',R2:'r2',DL:'dl',DR:'dr',DR2:'dr2','T-ANGLE':'a',TANGLE:'a',T_ANGLE:'a','A°':'a',A:'a',ANGLE_TIP:'a',D:'d',DIAMETER:'d',PRIEMER:'d'};
function parseToolTable(txt){const lines=String(txt).replace(/\r/g,'').split('\n');let hi=-1;
  for(let k=0;k<Math.min(lines.length,40);k++){const s=lines[k].trim();if(!s||/^BEGIN\b/i.test(s))continue;const toks=s.split(/[;\t,]|\s+/).map(x=>x.trim().toUpperCase()).filter(Boolean);
    if(toks.some(x=>TCOL[x]==='t')&&toks.some(x=>TCOL[x]==='r'||TCOL[x]==='d')){hi=k;break}}
  if(hi<0)return{tools:[],bad:[],err:'Nenašiel sa riadok s hlavičkou (stĺpce T a R alebo D).'};
  const H=lines[hi];const delim=/;/.test(H)?';':/\t/.test(H)?'\t':(/,/.test(H)&&!/\s{2,}/.test(H.trim()))?',':null;
  let cols;const rows=[];
  if(delim){cols=H.split(delim).map(x=>TCOL[x.trim().toUpperCase()]||null);
    for(const ln of lines.slice(hi+1)){if(/^\s*\[END\]/i.test(ln))break;if(!ln.trim())continue;const c=ln.match(new RegExp('(?:"[^"]*"|[^'+delim+'])*(?:'+delim+'|$)','g')).slice(0,-1).map(x=>x.endsWith(delim)?x.slice(0,-1):x);const o={};if(delim===','&&c.length>cols.length&&c.slice(cols.length).some(x=>x.trim()))o.many=1;cols.forEach((k,j)=>{if(k&&c[j]!=null)o[k]=c[j].trim().replace(/^"|"$/g,'')});rows.push(o)}}
  else{// pevné stĺpce podľa polohy názvov v hlavičke (TOOL.T); ak riadok nesedí, delenie medzerami
    const pos=[];H.replace(/\S+/g,(m,o)=>{pos.push([o,m.toUpperCase()]);return m});
    for(const ln of lines.slice(hi+1)){if(/^\s*\[END\]/i.test(ln))break;if(!ln.trim()||/^\s*BEGIN\b/i.test(ln))continue;const o={};
      for(let j=0;j<pos.length;j++){const k=TCOL[pos[j][1]];if(!k)continue;const a=j?pos[j][0]:0,b=j+1<pos.length?pos[j+1][0]:ln.length;o[k]=ln.slice(a,b).trim()}
      if(!/^\d+(\.\d+)?$/.test(o.t||'')){const w=ln.trim().split(/\s+/);const o2={};pos.forEach((p,j)=>{const k=TCOL[p[1]];if(k&&w[j]!=null)o2[k]=w[j]});Object.assign(o,o2)}
      rows.push(o)}}
  const nz=v=>{const x=numOr(v);return x===null||isNaN(x)?'':String(+x.toFixed(4))};
  const tools=[],bad=[];/* bad: riadky s neplatným číslom – nenačítajú sa a vypíšu sa */for(const o of rows){const t=String(o.t||'').trim().replace(/\.0+$/,'');if(!/^\d+(\.\d+)?$/.test(t))continue;
    if(o.many){bad.push({t,why:'viac stĺpcov ako v hlavičke (čiarka je oddeľovač aj desatinná čiarka)'});continue}
    const bk=['r','d','l','r2','dl','dr','dr2','a'].find(k=>{const x=numOr(o[k]);return x!==null&&isNaN(x)});if(bk){bad.push({t,why:'neplatné číslo „'+o[bk]+'“'});continue}
    let r=nz(o.r);if(r===''&&o.d!=null&&nz(o.d)!=='')r=String(+(parseFloat(nz(o.d))/2).toFixed(4));if(r==='')continue;
    const x={t,name:String(o.name||'').trim().toUpperCase(),r,l:nz(o.l)};for(const k of['r2','dl','dr','dr2','a']){const v=nz(o[k]);if(v!==''&&+v!==0)x[k]=v}tools.push(x)}
  return{tools,bad,err:tools.length?'':'V tabuľke sa nenašiel žiadny nástroj s číslom a polomerom.'}}
/* K2: riziká exportu TOOL.T (varovanie v aplikácii, kým nie je overený round-trip so skutočnou TOOL.T zo stroja) */
function toolTRisks(tools){const noL=[],longName=[];for(const t of tools){const l=numOr(t.l);if(!(l>0))noL.push(String(t.t));if(String(t.name||'').trim().length>32)longName.push(String(t.t))}return{noL,longName}}
function exportToolT(tools,unit){const W=[['T',8],['NAME',33],['L',12],['R',12],['R2',12],['DL',9],['DR',9],['DR2',9],['T-ANGLE',8]];
  const f=v=>{const x=numOr(v)||0;return(x<0?'-':'+')+String(+Math.abs(x).toFixed(4))};const fe=v=>{const x=numOr(v);return x===null||isNaN(x)?'':f(v)};// prázdne L a R ostanú prázdne; ostatné stĺpce majú aj v appke predvolenú 0
  const out=['BEGIN TOOL.T '+(unit||'MM'),W.map(([n,w])=>n.padEnd(w)).join('').trimEnd()];
  for(const t of tools.slice().sort((a,b)=>(+a.t||0)-(+b.t||0))){const v={T:String(t.t),NAME:(t.name||'').toUpperCase().replace(/\s+/g,'_').slice(0,32),L:fe(t.l),R:fe(t.r),R2:f(t.r2),DL:f(t.dl),DR:f(t.dr),DR2:f(t.dr2),'T-ANGLE':f(t.a)};
    out.push(W.map(([n,w])=>String(v[n]).padEnd(w)).join('').trimEnd())}
  out.push('[END]');return out.join('\r\n')+'\r\n'}
if(typeof module!=='undefined')module.exports={parseToolTable,exportToolT,toolTRisks,hmStamp,parsePNT,exportPNT,hmStamp,dmEncode,patPoints,parse,simulate,importText,exportText,exportFile,evalExpr,val,sv,numIn,numOr,badNum,decLine,QD,CY,OLD,qDef,fnum,sgn,tokPath,offsetChain};
