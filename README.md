# Pandire Associates & Co. — website

Static website for **Pandire Associates & Co. (A. S. Associates)**, served at
<https://pandireassociates.in/> from GitHub Pages. Plain HTML, CSS and JavaScript —
no framework and no build step.

```
index.html  about.html  practice-areas.html  contact.html  404.html
css/style.css          design system and layout
js/translations.js     English / हिंदी / मराठी dictionary (every key in all three)
js/main.js             language switcher, mobile menu, header state
assets/brand/          emblem and favicons
assets/img/            photographs (see docs/IMAGE-CREDITS.md)
scripts/validate-site.mjs   CI checks (links, assets, alt text, i18n parity, required content)
.github/workflows/pages.yml validate on PRs, deploy main to Pages
CNAME  robots.txt  sitemap.xml
```

## Editing text

Visible text is marked `data-i18n="key"`, attributes use `data-i18n-attr="alt:key"`.
Change the English in the HTML **and** the same key in all three blocks of
`js/translations.js`. The CI check fails if a key is missing in any language.

## Checking locally

```sh
node scripts/validate-site.mjs .
npx html-validate@9 --config .htmlvalidate.json "*.html"
npx http-server -p 8765 -c-1     # then open http://127.0.0.1:8765
```

## Deployment (GitHub Actions)

`.github/workflows/pages.yml`:

- **Pull requests to `main`** — assemble `_site/`, run `validate-site.mjs` and `html-validate`.
  Nothing is deployed.
- **Push to `main`** (or manual run) — same checks, then upload `_site/` as the Pages artifact and
  deploy with `actions/deploy-pages`. Only website files are published (not `scripts/`, `docs/`,
  `.github/` or the reference emblem).

### One-time manual setting

The repository currently uses *Deploy from a branch* (`main`, `/`). To switch to the workflow:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. Leave **Custom domain** as `pandireassociates.in` (the `CNAME` file is kept in the artifact too).
3. Re-run the workflow from the **Actions** tab (or push to `main`).

Until step 1 is done, merges to `main` keep publishing through the existing branch build, so the
site does not go down; the workflow's deploy job will report a configuration error, but its
validation still runs.

### Domain / HTTPS note

DNS for `pandireassociates.in` is proxied through Cloudflare, which serves HTTPS. GitHub reports
its own certificate for the domain as `bad_authz` because the proxy blocks GitHub's certificate
challenge. This does not affect visitors. Leave the current Cloudflare SSL setting as it is (do not switch to *Full (strict)* while GitHub's certificate is invalid). If you ever turn the
proxy off (DNS only), use *Remove* and then re-add the custom domain in Pages settings to reissue
GitHub's certificate.
