const http=require('http'),fs=require('fs'),path=require('path');
const root=__dirname;
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  let f=path.join(root,decodeURIComponent(u.pathname));
  if(!f.startsWith(root)){res.writeHead(403);return res.end();}
  fs.readFile(f,(e,b)=>{ if(e){res.writeHead(404);return res.end('nf');}
    const ext=path.extname(f).slice(1); const t={html:'text/html',jpg:'image/jpeg',png:'image/png',json:'application/json'}[ext]||'application/octet-stream';
    res.writeHead(200,{'Content-Type':t}); res.end(b); });
}).listen(3999,'127.0.0.1',()=>console.log('ready'));
