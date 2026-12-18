# CRYPTEX

A responsive Russian-language crypto-learning demo with a server-side account system.

## Current features

- Responsive landing page, asset overview, converter, guide, and FAQ.
- Local demo converter for BTC, ETH, USDT, and SOL using illustrative fixed values.
- Google OpenID Connect sign-in and Yandex ID OAuth sign-in (requires provider credentials).
- PostgreSQL-backed user profiles and server-side sessions.
- Profile display-name editing, sign-out, CSRF protection, OAuth state validation, and PKCE.
- Secure, HTTP-only session cookie; provider access tokens are not stored.
- Helmet security headers, auth rate limiting, and minimal profile data.

## Important limits

The converter remains a demonstration. Prices and balances are examples; there is no exchange, wallet custody, payment processing, or real transaction execution.

The account backend does not need or collect users' Google or Yandex passwords. It receives identity information from the providers after the user approves access.

## Deploy the full app

The GitHub Pages deployment is static and cannot run the account backend. Deploy this repository as a Node/Docker service on a host that supports Node.js and PostgreSQL (the included `Dockerfile` is suitable for Railway).

Required server environment variables:

- `APP_URL` — public HTTPS origin of the deployed app, without a trailing slash.
- `DATABASE_URL` — PostgreSQL connection string.
- `SESSION_SECRET` — random secret with at least 32 characters.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- `YANDEX_CLIENT_ID` and `YANDEX_CLIENT_SECRET`.

For local development, copy `.env.example` to `.env`, set the values, create a PostgreSQL database, then run:

```bash
npm install
npm start
```

## OAuth provider setup

After the server has a stable HTTPS domain, set the exact callback URLs below in each provider's developer console:

- Google Web application redirect URI: `APP_URL/auth/google/callback`
- Yandex ID Callback URL: `APP_URL/auth/yandex/callback`

For Google, create a Web application OAuth client and store its ID and secret in the server environment only.

For Yandex, create an app intended for user authorization and enable the minimum Yandex ID permissions needed for sign-in: `login:info`, `login:email`, and `login:avatar`. Store the app ID and secret in the server environment only.

Never commit real OAuth secrets, database URLs, session secrets, authorization codes, or tokens to GitHub. Do not send secrets in chat. Add them directly to the hosting provider's protected environment-variable settings.

## Security notes

- The app validates OAuth state and uses PKCE for authorization-code exchanges.
- Google ID tokens are verified for audience and nonce; email must be provider-verified.
- Yandex tokens are sent to the user-info API through the Authorization header, not placed in the URL.
- Accounts from different providers are not silently merged just because their e-mail values match.
- Sessions are stored in PostgreSQL and use HTTP-only, secure-in-production, SameSite=Lax cookies.
- The app stores a provider identifier, display name, optional e-mail, optional avatar URL, and timestamps. It does not store provider access tokens.

## Project files

- `index.html`, `style.css`, `script.js`, `auth.js` — public interface.
- `server.js` — Express application and OAuth/API routes.
- `package.json`, `Dockerfile` — runtime and container setup.
- `.env.example` — names of local environment variables, with no secrets.
