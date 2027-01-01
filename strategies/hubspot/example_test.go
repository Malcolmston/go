package hubspot_test

import (
	"io"
	"log"
	"net/http"

	"goported.com/passport"
	"goported.com/passport/strategies/hubspot"
	"goported.com/passport/strategies/oauth2"
)

// ExampleNew shows the full wiring for the HubSpot OAuth2 strategy. First the
// strategy is registered with passport via p.Use, passing the client
// credentials, the callback URL, and a verify function. Because HubSpot has no
// userinfo endpoint, the fetched oauth2.Profile carries an empty Raw map, so
// the verify function typically works from profile.AccessToken and rejects the
// login by returning a nil user (with a nil error). The /auth/hubspot route
// begins the flow by redirecting the browser to HubSpot's authorization page,
// and the /auth/hubspot/callback route completes it after HubSpot redirects
// back with an authorization code. In the browser, a user clicks a "Sign in
// with HubSpot" link pointing at /auth/hubspot, authorizes the app on HubSpot,
// and is returned to the callback route where the success handler runs.
func ExampleNew() {
	p := passport.New()

	// Register the strategy. The verify func maps the provider profile to your
	// application user (return a nil user to reject the login).
	p.Use(hubspot.New(
		"CLIENT_ID",
		"CLIENT_SECRET",
		"https://app.example.com/auth/hubspot/callback",
		func(profile oauth2.Profile) (user any, err error) {
			return profile.ID, nil
		},
	))

	mux := http.NewServeMux()
	// Redirect the browser to the provider to begin authorization.
	mux.Handle("/auth/hubspot", p.Authenticate("hubspot")(nil))
	// The provider redirects back here; the handler runs on success.
	mux.Handle("/auth/hubspot/callback", p.Authenticate("hubspot")(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "/", http.StatusFound)
		}),
	))

	// Install passport for every request, then serve.
	log.Fatal(http.ListenAndServe(":3000", passport.Chain(mux, p.Initialize(), p.Session())))
}

// Example_frontend shows the browser side of the HubSpot login flow. The front
// end does not talk OAuth itself; it is just an anchor pointing at the server's
// /auth/hubspot route. When the user clicks the link, the server redirects the
// browser to HubSpot, where the user authorizes the application. HubSpot then
// sends the browser back to the /auth/hubspot/callback route, which finishes
// the exchange and establishes the session. The page below is the entire
// client-side contribution to authentication.
func Example_frontend() {
	const page = `<!doctype html>
<html>
  <body>
    <a href="/auth/hubspot">Sign in with HubSpot</a>
  </body>
</html>`
	mux := http.NewServeMux()
	mux.HandleFunc("/login", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, page)
	})
	_ = mux
}
