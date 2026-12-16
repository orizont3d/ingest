# Contributing

Thank you for helping. A short list of what makes a change easy to accept:

- Open an issue first for anything larger than a fix, so the direction is agreed before you write code.
- Keep the package independent: no React, no map library, no global state, no network. The only runtime dependencies are `proj4` and `fflate`, and a new one needs a strong reason and an MIT-compatible license.
- "Null over wrong": a missing value stays missing (null). Never turn it into 0 or a guess. An unknown coordinate system is refused, not assumed.
- Every file that can hurt must have a test with a synthetic fixture generated in the test (no real data of a place or a person).
- Texts are American English, with a plain hyphen and no em dash or en dash.
- Run `npm install`, `npm run build`, `npm test` and `npx tsc --noEmit`. All four must pass.

## Sign-off (DCO)

Every commit must carry a `Signed-off-by` line, which says you wrote the change or have the right to submit it under the MIT license (https://developercertificate.org). Add it with `git commit -s`.

## Contact

Questions about conduct or security: alexa@maptheclouds.com.
