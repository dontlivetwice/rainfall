import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const types={html:'text/html',css:'text/css',js:'text/javascript',png:'image/png',svg:'image/svg+xml'}
createServer(async(req,res)=>{
  const file=req.url.split('?')[0].slice(1)||'index.html'
  try {
    if(!/^[a-z]+\.(html|css|js|png|svg)$/.test(file)) throw Error()
    const bytes=await readFile('dist/'+file)
    res.writeHead(200,{'Content-Type':types[file.split('.')[1]],'Cache-Control':'no-store'})
    res.end(bytes)
  }catch {res.writeHead(404);res.end()}
}).listen(8790,'127.0.0.1',()=>console.log('http://127.0.0.1:8790/'))
