// Rebuild lib/relinks.json from the snapshots saved by scripts/download.js. Never touches the database.
import fs from 'node:fs'
import {buildCatalog} from '../lib/catalog.js'
import {relinkRows} from '../lib/relink.js'
const read=dir=>fs.readdirSync(dir).filter(f=>/^\d+\.json$/.test(f)).flatMap(f=>JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')).items)
const nc=read('node_modules/.kphim-cache'),kk=read('node_modules/.kk-cache')
// The importer already linked everything the ID and full-title rules can find.
const known=new Set(relinkRows(buildCatalog(nc,kk,false).movies).map(r=>r.nc))
const rows=relinkRows(buildCatalog(nc,kk).movies).filter(r=>!known.has(r.nc))
fs.writeFileSync('lib/relinks.json','[\n'+rows.map(r=>JSON.stringify(r)).join(',\n')+'\n]\n')
console.log('Pairs saved:',rows.length)
