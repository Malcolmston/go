package pinterest_test

import (
	"log"
	"net/http"

	"goported.com/passport"
	"goported.com/passport/strategies/oauth2"
	"goported.com/passport/strategies/pinterest"
)

// ExampleNew shows the full wiring for the Pinterest OAuth2 strategy. It
// registers the strategy with passport and then mounts the two routes the flow
// needs. The first route begins authorization by redirecting the browser to
// Pinterest, and the second is the callback Pinterest redirects back to with an
// authorization code. The verify func maps the fetched provider profile to your
// application user, and returning a nil user rejects the login. Finally the mux
// is wrapped with passport's Initialize and Session middleware so the
// authenticated user is available on later requests.
func ExampleNew() {
	p := passport.New()

	// Register the strategy. The verify func maps the provider profile to your
	// application user (return a nil user to reject the login).
	p.Use(pinterest.New(
		"CLIENT_ID",
		"CLIENT_SECRET",
		"https://app.example.com/auth/pinterest/callback",
		func(profile oauth2.Profile) (user any, err error) {
			return profile.ID, nil
		},
	))

	mux := http.NewServeMux()
	// Redirect the browser to the provider to begin authorization.
	mux.Handle("/auth/pinterest", p.Authenticate("pinterest")(nil))
	// The provider redirects back here; the handler runs on success.
	mux.Handle("/auth/pinterest/callback", p.Authenticate("pinterest")(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "/", http.StatusFound)
		}),
	))

	// Install passport for every request, then serve.
	log.Fatal(http.ListenAndServe(":3000", passport.Chain(mux, p.Initialize(), p.Session())))
}

// Example_frontend shows the browser side of the Pinterest login. A real
// application renders a page with a "Sign in with Pinterest" link that points at
// the server's /auth/pinterest route. Clicking it hands the browser to passport,
// which issues the 302 redirect to Pinterest's authorization endpoint. After the
// user authorizes the app, Pinterest redirects back to the
// /auth/pinterest/callback route wired in ExampleNew. No client-side JavaScript
// is required for the redirect flow.
func Example_frontend() {
	mux := http.NewServeMux()
	mux.HandleFunc("/login", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(`<!doctype html>
<html>
  <body>
    <!-- Anchor to the server route that starts the OAuth2 redirect. -->
    <a href="/auth/pinterest">Sign in with Pinterest</a>
  </body>
</html>`))
	})
	log.Fatal(http.ListenAndServe(":3000", mux))
}
