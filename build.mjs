import {readFileSync, writeFileSync} from 'node:fs'
const result=await Bun.build({entrypoints:['./src/main.js'],minify:true,target:'browser',format:'iife'})
if(!result.success)throw new AggregateError(result.logs)
const js=(await result.outputs[0].text()).replaceAll('</script','<\\/script')
const sky=readFileSync('assets/sky.jpg').toString('base64')
const sunset=readFileSync('assets/sunset.jpg').toString('base64')
const license=readFileSync('LICENSE-three','utf8')+'\n'+readFileSync('LICENSE-tokyo-platform','utf8')
const body='<script>/*\n'+license+'*/\nwindow.SUNSET="data:image/jpeg;base64,'+sunset+'";window.SKY="data:image/jpeg;base64,'+sky+'";\n'+js+'\n</script>'
writeFileSync(process.argv[2] || '../Dingchuang.html',readFileSync('index.html','utf8').replace('<script type="module" src="./src/main.js"></script>',()=>body))
