const http=require('http'),fs=require('fs');const img=fs.readFileSync(process.argv[2]);
const ok=JSON.stringify({candidates:[{content:{parts:[{text:JSON.stringify({items:[{name:'Rice',foodId:null,estimatedGrams:200,confidence:'high',alternatives:[],per100g:{kcal:130,protein:2.7,carbs:28,fat:.3,fibre:.4}}]})}]}}]});
http.createServer((q,r)=>{if(q.url.startsWith('/img')){r.end(img);return}
const m=fs.readFileSync('/tmp/mode','utf8').trim();let n=0;q.on('data',d=>n+=d.length).on('end',()=>{console.log(new Date().toISOString(),m,q.method,q.url,n);
if(m==='hang')return;if(m==='slowbody'){r.writeHead(200,{'content-type':'application/json'});r.write(ok.slice(0,30));return}
if(m==='503'){r.writeHead(503);r.end('{"error":{"code":503}}');return}if(m==='400'){r.writeHead(400);r.end('{"error":{"code":400}}');return}r.setHeader('content-type','application/json');const z=require('zlib');const e=m.split('-')[1];if(e){r.setHeader('content-encoding',e);r.end(e==='br'?z.brotliCompressSync(ok):e==='zstd'?z.zstdCompressSync(ok):z.gzipSync(ok))}else r.end(ok)})}).listen(8088);
