package deezer_test

import (
	"fmt"
	"log"
	"net/http"

	"goported.com/passport"
	"goported.com/passport/strategies/deezer"
	"goported.com/passport/strategies/oauth2"
)

// ExampleNew shows the full server-side wiring for the Deezer OAuth2 strategy. It
// registers the strategy with a passport instance, supplying a verify func that
// maps the fetched provider profile to your application's user (returning a nil
// user rejects the login). It then mounts two routes: an initiation route that
// redirects the browser to Deezer's authorization endpoint, and a callback route
// that Deezer redirects back to with an authorization code. On the callback the
// strategy exchanges the code for an access token; because Deezer exposes no
// userinfo endpoint here, the verify func typically calls the Deezer API itself
// with profile.AccessToken to resolve the user. Finally it wraps the mux with
// passport's Initialize and Session middleware so the authenticated user is
// persisted across requests.
func ExampleNew() {
	p := passport.New()

	// Register the strategy. Deezer returns no profile automatically, so use the
	// access token to look the user up; return a nil user to reject the login.
	p.Use(deezer.New(
		"CLIENT_ID",
		"CLIENT_SECRET",
		"https://app.example.com/auth/deezer/callback",
		func(profile oauth2.Profile) (user any, err error) {
			return profile.AccessToken, nil
		},
	))

	mux := http.NewServeMux()
	// Redirect the browser to the provider to begin authorization.
	mux.Handle("/auth/deezer", p.Authenticate("deezer")(nil))
	// The provider redirects back here; the handler runs on success.
	mux.Handle("/auth/deezer/callback", p.Authenticate("deezer")(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "/", http.StatusFound)
		}),
	))

	// Install passport for every request, then serve.
	log.Fatal(http.ListenAndServe(":3000", passport.Chain(mux, p.Initialize(), p.Session())))
}

// Example_frontend shows the browser-facing half of the Deezer login flow. It
// serves a minimal HTML login page whose only interactive element is a "Sign in
// with Deezer" anchor pointing at the /auth/deezer initiation route wired up in
// ExampleNew. The browser never sees the client secret or handles tokens:
// clicking the link simply navigates to your server, which issues the OAuth2
// redirect to Deezer. After the user authorizes the application, Deezer returns
// them to the callback route and the session is established. Serve this page from
// any public, unauthenticated route such as your site's login screen.
func Example_frontend() {
	mux := http.NewServeMux()
	mux.HandleFunc("/login", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html>
<title>Log in</title>
<a href="/auth/deezer">Sign in with Deezer</a>
`)
	})

	log.Fatal(http.ListenAndServe(":3000", mux))
}
