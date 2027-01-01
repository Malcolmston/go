// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import pins from '../../../data/cloudflare-parity-pins.json';
const { getContext, fetchRunner, limit }=vi.hoisted(()=>({
  getContext:vi.fn(),fetchRunner:vi.fn(),limit:vi.fn(),
}));
vi.mock('@opennextjs/cloudflare',()=>({getCloudflareContext:getContext}));
import { getCloudflareParityCatalog, allowCloudflareParity, runCloudflareParity } from '../../../api/_lib/live-parity-cloudflare';

const node=pins.find(r=>r.runtime==='node')!;
const pin=node.verified.react!;
const advertised={id:'react',group:'sandbox',provider:'cloudflare',language:'node',
  sourceCommit:node.sourceCommit,upstream:pin.upstream,goModule:pin.goModule,gitSha:pin.gitSha,cases:0};
const evidence={harness:'react',runtime:'node',sourceCommit:node.sourceCommit,
  goSourceCommits:{[pin.goModule]:pin.gitSha},status:'differences',
  counts:{total:10,match:7,mismatch:2,deviations:1,errors:0}};

beforeEach(()=>{
  vi.resetAllMocks();
  getContext.mockReturnValue({env:{PLAYGROUND_RUNNER:{fetch:fetchRunner},PARITY_IP_LIMIT:{limit}}});
  limit.mockResolvedValue({success:true});
});
describe('Cloudflare live parity',()=>{
  it('advertises only current pinned identities reported ready by the private worker',async()=>{
    fetchRunner.mockResolvedValue(Response.json({runners:{react:advertised,unknown:{...advertised,id:'unknown'}}}));
    expect(Object.keys(await getCloudflareParityCatalog()||{})).toEqual(['react']);
    fetchRunner.mockResolvedValue(Response.json({runners:{react:{...advertised,gitSha:'0'.repeat(40)}}}));
    expect(await getCloudflareParityCatalog()).toEqual({});
  });
  it('runs a fresh fixed comparison and preserves genuine differences',async()=>{
    fetchRunner.mockResolvedValueOnce(Response.json({runners:{react:advertised}}));
    const r=(await getCloudflareParityCatalog())!.react;
    fetchRunner.mockResolvedValueOnce(Response.json(evidence));
    const result=await runCloudflareParity(r,new AbortController().signal,vi.fn());
    expect(result).toMatchObject({mode:'live',cases:10,match:7,mismatch:2,deviations:1,gitSha:pin.gitSha,caseResults:[]});
    expect(result.parityPercent).toBeCloseTo(700/9);
    const request=fetchRunner.mock.calls[1][0] as Request;
    expect(new URL(request.url).pathname).toBe('/parity/run');
    expect(await request.json()).toEqual({library:'react'});
  });
  it('rejects any stale identity or incomplete comparison',async()=>{
    fetchRunner.mockResolvedValueOnce(Response.json({runners:{react:advertised}}));
    const r=(await getCloudflareParityCatalog())!.react;
    fetchRunner.mockResolvedValueOnce(Response.json({...evidence,sourceCommit:'0'.repeat(40)}));
    await expect(runCloudflareParity(r,new AbortController().signal,vi.fn())).rejects.toThrow();
    fetchRunner.mockResolvedValueOnce(Response.json({...evidence,counts:{...evidence.counts,errors:1}}));
    await expect(runCloudflareParity(r,new AbortController().signal,vi.fn())).rejects.toThrow();
  });
  it('fails closed without the distributed per-IP limit',async()=>{
    limit.mockResolvedValue({success:false});
    expect(await allowCloudflareParity(new Request('https://goported.com',{headers:{'cf-connecting-ip':'192.0.2.1'}}))).toBe(false);
    expect(limit).toHaveBeenCalledWith({key:'192.0.2.1'});
    getContext.mockReturnValue({env:{}});
    expect(await getCloudflareParityCatalog()).toBeNull();
  });
});
