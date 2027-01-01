package meetup_test

import (
	"log"
	"net/http"

	"goported.com/passport"
	"goported.com/passport/strategies/meetup"
	"goported.com/passport/strategies/oauth2"
)

// ExampleNew shows the full server-side wiring for the Meetup OAuth2 strategy. It
// registers the strategy with passport under the name "meetup", supplying the
// client credentials, the callback URL, and a verify function that maps the result
// to your application user. The /auth/meetup route begins login by redirecting the
// browser to Meetup; with no ?code= present the strategy issues that redirect.
// Meetup then redirects back to /auth/meetup/callback with a code, which the
// strategy exchanges for an access token before running verify. Because Meetup has
// no userinfo endpoint here, identify the user from Profile.AccessToken inside
// verify; on success the callback handler runs and the user is established in the
// session.
func ExampleNew() {
	p := passport.New()

	// Register the strategy. The verify func maps the provider profile to your
	// application user (return a nil user to reject the login).
	p.Use(meetup.New(
		"CLIENT_ID",
		"CLIENT_SECRET",
		"https://app.example.com/auth/meetup/callback",
		func(profile oauth2.Profile) (user any, err error) {
			return profile.ID, nil
		},
	))

	mux := http.NewServeMux()
	// Redirect the browser to the provider to begin authorization.
	mux.Handle("/auth/meetup", p.Authenticate("meetup")(nil))
	// The provider redirects back here; the handler runs on success.
	mux.Handle("/auth/meetup/callback", p.Authenticate("meetup")(
		http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "/", http.StatusFound)
		}),
	))

	// Install passport for every request, then serve.
	log.Fatal(http.ListenAndServe(":3000", passport.Chain(mux, p.Initialize(), p.Session())))
}

// Example_frontend shows the browser side of Meetup login. It serves a page
// containing a single "Sign in with Meetup" link that points at the application's
// /auth/meetup route. When the visitor clicks it, the passport Authenticate
// handler mounted on that route redirects the browser onward to Meetup's consent
// screen. After the user approves, Meetup redirects back to the callback route
// wired in ExampleNew, which completes the login. This handler renders only the
// entry-point link; the OAuth redirect dance itself is handled server-side by the
// strategy.
func Example_frontend() {
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(`<!doctype html>
<title>Sign in</title>
<a href="/auth/meetup">Sign in with Meetup</a>`))
	})
	log.Fatal(http.ListenAndServe(":3000", mux))
}
