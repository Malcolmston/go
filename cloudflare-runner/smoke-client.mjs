// Local-only CLI probe. Do not publish as a Worker.
export default {
  async fetch(request, env) {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/verify') return new Response('Not found',{status:404});
    return env.RUNNER.fetch('https://goported-runner.internal/verify',{method:'POST'});
  },
};
