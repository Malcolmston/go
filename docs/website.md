# Website development and operating costs

The Next.js site lives at the repository root. Use Node 22 and the pinned pnpm
version in package.json.

    pnpm install --frozen-lockfile
    pnpm dev
    pnpm typecheck
    pnpm typecheck:tests
    pnpm test
    pnpm build
    pnpm start

The developer server and production prebuild generate the local graph, symbol
and security data from the committed documentation and manifests. No private
Font Awesome registry or external search index is needed. Search is ranked
locally with BM25; filters are applied before the result limit. The browser
has a compact bundled index as a fallback. GitHub release history is fetched only when the visitor requests a particular repository, through the existing cached API. The aggregate catalog no longer loads every release badge at once, so ordinary browsing requires no GitHub credential.

## Optional AI and execution
Without CHAT_MODEL, /ask is documentation search, and /api/chat declines model
requests. To explicitly opt into hosted AI, set CHAT_MODEL (provider/model)
at **build and runtime** in your deployment. Provider usage may cost money.
CHAT_SANDBOX_ENABLED separately opts into isolated code execution; it can
incur sandbox compute charges. Do not expose a private local model server
directly to the internet; a self-hosted model would need a deliberately
configured and authenticated serving environment. No Q&A history is sent to
an external database.

## Retired services
Upstash Search, its reindex job and the private Font Awesome Pro kit are no
longer used by the website. After a successful production deploy and smoke
test, remove unused integration credentials and review/cancel the associated
Upstash subscription in the provider dashboard if it is not used elsewhere.
Removing source-code references alone does not terminate a subscription.
Hosting, domain registration, bandwidth and optional server functions may
still incur costs depending on plan and usage.

## Developer portal and examples

The application uses an app-specific portal stylesheet, categorized navigation,
keyboard-accessible global search, and catalog ecosystem filters. Each library
page includes the committed example project with complete main.go, go.mod,
go.sum, README and local run instructions. The browser uses the built-in local
search index. Program files are displayed as text; shortened files cannot be
downloaded as complete files. The free default does not execute visitor code
on cloud infrastructure. The optional AI sandbox uses the pinned Vercel
Container Registry Go image and is separately opt-in.

Example project files are generated as individual static JSON assets and fetched only when their Examples tab is opened. The landing and overview HTML do not embed the source or dependency files.
