// Development only. The installed plugin serves pre-rendered local assets.
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const read = name => fs.readFileSync(path.join(__dirname,name))
const plugin = path.join(__dirname,'../plugins/swarm')

async function render() {
  const assets = path.join(plugin,'skills/swarm/assets')
  await sharp(read('icon.svg'),{density:192}).resize(96).png()
    .toFile(path.join(assets,'swarm.png'))
  await sharp(read('mascot.png')).resize(384).png()
    .toFile(path.join(assets,'logo.png'))

  // Original sheet coordinates, including a narrow transparent gutter for each face.
  const bounds = [
    [34,17,390,392], [428,18,390,390], [830,18,390,390],
    [25,428,400,390], [431,427,386,388], [820,428,406,400],
    [28,842,390,398], [419,844,395,396], [815,845,426,396]
  ]
  const size=120
  const sheet=sharp(read('avatars.png'))
  const background='#0000'
  const tiles=await Promise.all(bounds.map(async ([left,top,width,height],i)=>({
    left:(i%3)*size,top:Math.floor(i/3)*size,
    input:await sheet.clone().extract({left,top,width,height})
      .resize(size,size,{fit:'contain',background}).png().toBuffer()
  })))
  const packed=await sharp({create:{width:size*3,height:size*3,channels:4,background}})
    .composite(tiles).webp({quality:90,alphaQuality:90,effort:6,smartSubsample:true}).toBuffer()

  // Embed one sheet so running dashboards can refresh without a new server route.
  const file=path.join(plugin,'ui/index.html')
  const html=fs.readFileSync(file,'utf8')
  const slot=/<template id="portraits">[^<]*<\/template>/
  if(!slot.test(html)) throw Error('Missing portrait template')
  fs.writeFileSync(file,html.replace(slot,'<template id="portraits">'+packed.toString('base64')+'</template>'))
}
render().catch(error=>{console.error(error);process.exitCode=1})
