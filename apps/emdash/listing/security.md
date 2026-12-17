Report security issues to support@stalkchain.com.

- Declared access: `network:request` limited to `data.stalkchain.com`. No content, media, user, comment or email access.
- The API key is a `secret` setting, encrypted at rest by EmDash and only sent to `data.stalkchain.com` as a Bearer token.
- Every request carries an `X-Max-Credits` cap so a single refresh can never cost more than expected.
- The public `card` route is GET-only, validates its input, serves only editor-registered cards and returns HTML in which every upstream value is escaped.
