/** Operator-only: warm checked-in harnesses and create a reusable snapshot.
 * No request handler may install dependencies or create these snapshots.
 */
import { Sandbox } from '@vercel/sandbox';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../..');
const lang=process.argv[2];
const groups={
 node:'axios chalk cheerio express gltf handlebars jest jose jwt lodash markdown moment morgan nodemailer passport pdfkit prisma puppeteer react sequelize sharp socket.io yaml',
 python:'algebra fastmcp matplotlib numpy opencv pandas rrule streamlit networkx scipy sklearn toml',
 java:'lucene quartz',ruby:'migrate',elixir:'liveview oban',rust:'sled',c:'jq redis sqlite',
};
const install={
 node:'sudo dnf install -y golang gcc gcc-c++ make',
 python:'sudo dnf install -y golang gcc gcc-c++ make python3.12 python3.12-pip && sudo ln -sf /usr/bin/python3.12 /usr/local/bin/python3 && python3 --version',
 java:'sudo dnf install -y golang java-21-amazon-corretto-devel maven',
 ruby:'sudo dnf install -y golang ruby ruby-devel rubygem-json gcc gcc-c++ make sqlite-devel && ruby -v && sudo gem install bundler -v 2.7.2 --no-document',
 elixir:'sudo dnf install -y golang erlang elixir',
 rust:'sudo dnf install -y golang rust cargo gcc gcc-c++ make',
 c:`set -eu
sudo dnf install -y golang gcc gcc-c++ make tcl openssl-devel tar gzip
tmp=$(mktemp -d); cd "$tmp"
curl -fsSLO https://github.com/jqlang/jq/releases/download/jq-1.7.1/jq-linux-amd64
curl -fsSLO https://github.com/jqlang/jq/releases/download/jq-1.7.1/sha256sum.txt
grep 'jq-linux-amd64$' sha256sum.txt | sha256sum -c -
sudo install -m755 jq-linux-amd64 /usr/local/bin/jq
curl -fsSL https://sqlite.org/2024/sqlite-autoconf-3450300.tar.gz -o sqlite.tar.gz
echo 'b2809ca53124c19c60f42bf627736eae011afdcc205bb48270a5ee9a38191531  sqlite.tar.gz' | sha256sum -c -
tar -xzf sqlite.tar.gz
(cd sqlite-autoconf-3450300 && ./configure --prefix=/usr/local && make -j2 && sudo make install)
curl -fsSL https://download.redis.io/releases/redis-8.2.2.tar.gz -o redis.tar.gz
echo '4e340e8e822a82114b6fb0f7ca581b749fa876e31e36e9fbcb75416bec9d0608  redis.tar.gz' | sha256sum -c -
tar -xzf redis.tar.gz
(cd redis-8.2.2 && make -j2 MALLOC=libc BUILD_TLS=no redis-server && sudo install -m755 src/redis-server /usr/local/bin/)
cd /; rm -rf "$tmp"`,
};
if(!Object.hasOwn(groups,lang))throw Error('unknown runtime');
const ids=groups[lang].split(' ');
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const S=await Sandbox.create({...(lang==='elixir'?{image:'go:1.25.2'}:{runtime:'node24'}),persistent:false,timeout:20*60_000,resources:{vcpus:2}});
let snapped=false;
try {
 async function command(cmd,args,timeout=120000){
  const c=await S.runCommand(cmd,args,{timeoutMs:timeout});
  if(c.exitCode!==0){console.log((await c.stdout()).slice(-1200),(await c.stderr()).slice(-1200));throw Error(cmd+' failed '+c.exitCode);}
  return c;
 }
 console.log('created',lang);
 if(lang==='elixir'){
  const c=await S.runCommand({cmd:'sh',args:['-c','apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y python3 erlang elixir unzip curl ca-certificates && curl -fsSL https://builds.hex.pm/builds/elixir/v1.18.4-otp-25.zip -o /tmp/elixir.zip && mkdir -p /opt/elixir && unzip -q /tmp/elixir.zip -d /opt/elixir && for x in elixir elixirc iex mix; do ln -sf /opt/elixir/bin/$x /usr/local/bin/$x; done && elixir --version && mkdir -p /vercel/sandbox && ln -s /workspace/repo /vercel/sandbox/repo'],timeoutMs:300000});
  if(c.exitCode!==0){console.log((await c.stderr()).slice(-1600));throw Error('Elixir toolchain setup failed');}
 }else await command('sh',['-c',install[lang]],lang==='c'?600000:240000);
 console.log('toolchain installed',lang);
 await command('git',['clone','--no-checkout','--depth','1','https://github.com/Malcolmston/go.git','repo'],120000);
 await command('git',['-C','repo','fetch','--depth','1','origin',commit],120000);
 await command('git',['-C','repo','checkout','--detach',commit],120000);
 await command('git',['-C','repo','submodule','update','--init','--depth','1','--jobs','4','--',...ids],240000);
 // Copy the versioned orchestration code from the candidate branch.
 await S.writeFiles(await Promise.all(['scripts/run-live-parity.py','scripts/live-parity/sandbox_driver.py'].map(async name=>({path:'repo/'+name,content:await readFile(path.join(root,name))}))));
 const warmed=[];
 for (const id of ids){
  try {
   // Python 3.12 is used where installed, via a private wrapper (other
   // runtimes use the system Python for the orchestration script).
   const c=await command('sh',['-c','cd repo && python3 scripts/live-parity/sandbox_driver.py '+lang+' '+id+' --warm'],150000);
   console.log('WARM',id,(await c.stdout()).trim().slice(-400));warmed.push(id);
  }catch(e){console.log('NOT WARM',id,e.message);const log=await S.readFileToBuffer({path:'/tmp/live-parity-output/'+id+'/run.log'}).catch(()=>null);if(log)console.log(log.toString().slice(-1000));}
 }
 if(!warmed.length)throw Error('no harness warmed');
 await S.updateNetworkPolicy('deny-all');
 const verified=[];
 for(const id of warmed){
  try{
   const c=await command('sh',['-c','cd repo && python3 scripts/live-parity/sandbox_driver.py '+lang+' '+id],120000);
   console.log('OFFLINE',id,(await c.stdout()).trim().slice(-400));verified.push(id);
  }catch(e){console.log('NOT OFFLINE',id,e.message);}
 }
 if(!verified.length)throw Error('no offline comparison verified');
 // Remove transient comparison outputs before snapshotting.
 await command('rm',['-rf','/tmp/live-parity-output']);
 const snap=await S.snapshot({expiration:30*24*60*60_000});snapped=true;
 const metadata={runtime:lang,sourceCommit:commit,snapshotId:snap.snapshotId,verified,createdAt:new Date().toISOString()};
 await writeFile(path.join(root,'live-parity-artifacts','sandbox-'+lang+'.json'),JSON.stringify(metadata,null,2)+'\n');
 console.log('SNAPSHOT',lang,snap.snapshotId,verified);
}finally{if(!snapped)await S.stop();}
