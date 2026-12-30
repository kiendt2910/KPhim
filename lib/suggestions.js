export function typoPatterns(text){
 const chars=Array.from(text)
 if(chars.length<4||chars.length>36)return []
 const patterns=new Set()
 for(let i=0;i<chars.length;i++){
  const a=chars.slice(0,i).join(''),b=chars.slice(i+1).join('')
  for(const token of ['','_',chars[i]+'_'])patterns.add('% '+a+token+b+'%')
  if(b)patterns.add('% '+a+chars[i+1]+chars[i]+chars.slice(i+2).join('')+'%')
 }
 return [...patterns]
}
