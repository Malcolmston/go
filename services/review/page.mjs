// All repository and user-provided text is inserted into the DOM by client.js.
export function page() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>Code review · GoPorted Git</title>
  <link rel="stylesheet" href="/review/style.css">
  <script src="/review/client.js" defer></script>
</head>
<body>
  <header hidden>
    <div class="frame bar">
      <a class="brand" href="/"><b>g.</b>GoPorted Git</a>
      <nav aria-label="Primary"><a href="/">Repositories</a><a href="/ci">PortCI</a><a href="https://api.goported.com/dashboard">Contributions</a></nav>
    </div>
  </header>
  <main class="frame">
    <div id="heading" class="bar"></div>
    <section id="account" hidden aria-label="Connect account"></section>
    <nav id="tabs" aria-label="Repository" hidden></nav>
    <div id="alerts" role="alert"></div>
    <div id="notice" role="status"></div>
    <div id="workspace" tabindex="-1"><p>Loading repository…</p></div>
    <noscript>Enable JavaScript to view issues and review code.</noscript>
  </main>
</body>
</html>`
}
