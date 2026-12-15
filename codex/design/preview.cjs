// Publish only the in-memory sample captured by tests/pool-ui.cjs.
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')
const captures = path.join(__dirname, '../.check/interface')
const out = path.join(__dirname, '../preview')
const views = { pool:'tasks', handoff:'board', knowledge:'knowledge', members:'roles',
  graph:'graph', 'mobile-board':'mobile', 'mobile-tasks':'mobile-tasks' }

async function publish() {
  fs.mkdirSync(out, { recursive:true })
  for (const [shot, name] of Object.entries(views)) {
    fs.copyFileSync(path.join(captures, shot+'.png'), path.join(out, name+'.png'))
  }
  // Keep the first frame useful in readers with animation disabled.
  const frames = await Promise.all(['tasks','board','knowledge','roles','graph']
    .map(name => sharp(path.join(out, name+'.png')).resize(1152).png().toBuffer()))
  await sharp(frames, { join:{ animated:true } })
    .gif({ delay:[4400,3600,3600,3200,4200], loop:0, dither:0, effort:5 })
    .toFile(path.join(out, 'tour.gif'))
}
publish().catch(error => {console.error(error); process.exitCode=1})
