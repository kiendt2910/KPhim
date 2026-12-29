import {scrypt,randomBytes,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
const derive=promisify(scrypt)
const key=(password,salt)=>derive(password,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024})
export async function hashPassword(password){
 const salt=randomBytes(16)
 const hash=await key(password,salt)
 return ['s1',salt.toString('hex'),hash.toString('hex')].join('.')
}
export async function matches(password,record){
 const [version,salt,hash]=String(record||'').split('.')
 const actual=await key(password,Buffer.from(salt||'00'.repeat(16),'hex'))
 return version==='s1'&&hash?.length===128&&timingSafeEqual(actual,Buffer.from(hash,'hex'))
}
