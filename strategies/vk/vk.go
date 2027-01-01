// Package vk provides a Passport strategy preset for signing users in with
// VK using OAuth 2.0. It is the Go port of the passport-vkontakte strategy from the
// Passport.js ecosystem, and is a thin configuration wrapper over
// strategies/oauth2 that hard-codes VK's authorization and token endpoints
// so that callers only supply their client credentials and a verify callback.
//
// Reach for this package when you want a "Sign in with VK" button in a
// net/http server without hand-rolling the OAuth 2.0 authorization-code dance.
// VK is a social network widely used across Russian-speaking regions. Because it delegates to strategies/oauth2, it behaves identically to
// every other provider preset in this library, so switching identity providers
// is close to a one-line change.
//
// Authentication is the standard OAuth 2.0 authorization-code flow split across
// two routes. The login route calls Authenticate, which issues a 302 redirect
// to VK's authorization endpoint carrying the client id, the requested
// scopes, the registered callback URL, and an opaque single-use state value for
// CSRF protection. After the user consents, VK redirects back to the
// callback route with an authorization code; the strategy exchanges that code
// at the token endpoint, fetches the profile from the userinfo endpoint, and then invokes the verify callback.
//
// The verify callback receives an oauth2.Profile and returns the application
// user to log in, or a nil user to reject the login. The redirect URL passed to
// New must exactly match one registered in your VK application settings, or
// the callback will be refused by the provider. The requested scopes default to email, which determine what the resulting access token can read. The state
// parameter is generated and validated automatically, so a missing or mismatched
// state fails the callback. VK returns the email address alongside the access token rather than in the userinfo body, and only when the email scope is granted.
//
// Parity with the Node original is limited to endpoint configuration and the
// verify-callback shape: as with passport-vkontakte, you register the strategy, expose a
// login route and a callback route, and map the provider profile to a user.
// Profile field population depends on VK's response and this library's
// oauth2.Profile mapping, which may normalize fewer fields than the Node
// strategy's provider-specific profile parser.
package vk

import "goported.com/passport/strategies/oauth2"

// New returns an OAuth2 strategy configured for VK. verify maps the fetched
// profile to an application user.
func New(clientID, clientSecret, redirectURL string, verify oauth2.VerifyFunc) *oauth2.Strategy {
	return oauth2.New("vk", oauth2.Config{
		ClientID:     clientID,
		ClientSecret: clientSecret,
		RedirectURL:  redirectURL,
		AuthURL:      "https://oauth.vk.com/authorize",
		TokenURL:     "https://oauth.vk.com/access_token",
		UserInfoURL:  "https://api.vk.com/method/users.get",
		Scopes:       []string{"email"},
	}, verify)
}
