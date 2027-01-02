// Standalone Git modules have no playground entry. Registry visibility still
// comes exclusively from the snapshot, frozen history and approved receipts.
import core from './repository-catalog.json' with {type:'json'}
import standalone from './standalone-catalog.json' with {type:'json'}
import hosted from './hosted-repos.json' with {type:'json'}

for (const id of Object.keys(standalone)) {
  if (!hosted.includes(id) || Object.hasOwn(core,id)) throw Error('Invalid standalone module '+id)
}
export default {...core, ...standalone}
