import { portalHeader } from '../shared/portal-theme.mjs'

export function accountPage(review=false) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${review?'Package review':'Your account'} · GoPorted Git</title>
  <link rel="stylesheet" href="/review/account.css">
  <script src="/review/${review?'account-review':'account'}.js" defer></script>
</head>
<body class="portal-service">
  ${portalHeader('git','<a href="/">Browse public repositories</a>')}
  <main class="portal-service-main" id="service-main">
    <div class="portal-service-crumb">
      <a href="/">Git</a><span aria-hidden="true">/</span><a href="/review/account">Your account</a>
      <div id="profile" class="row"></div>
    </div>
    <div id="workspace"><p role="status">Opening ${review?'package review':'your account'}…</p></div>
    <noscript>Enable JavaScript to sign in with a passkey and manage your repositories.</noscript>
  </main>
</body>
</html>`
}
