# 전국 일반음식점 검색
The main Jekyll site stays on GitHub Pages. This optional Worker is a separate read-only service. Do not move the site's DNS, enable a paid plan, or enable the front end before verifying the Worker. The existing Bundang collection and visit journal are unchanged.

## Owner-approved setup
1. In the site owner's Cloudflare Workers account, provision this Worker from this directory with Wrangler 4.36+ and the checked-in config. Confirm the hosting plan and the public request allowance before deployment.
2. Set the Worker secret **DATA_GO_KR_KEY** to the non-URL-encoded Data.go.kr key for API 15154916, supplied through Cloudflare's secret editor or `npx wrangler secret put DATA_GO_KR_KEY`. Never put the key in this repository, an issue, HTML, chat, or the public Worker configuration. The existing GitHub secret does not automatically transfer to Cloudflare. Use a newly issued key if a key has been shared in chat.
3. With Origin `https://h0o0n.github.io`, verify the Worker's `/restaurants` response for Seoul's Mapo district, for a business-name search, and for period=all. Confirm the CORS allowlist, the rate limiter, and the separate daily uncached request cap, and leave enough upstream quota for the existing scheduled GitHub refresh. The provider says it publishes daily, with currentness based on two days prior; this is on-demand querying, not same-day business status.
4. Set the public endpoint URL (not a key) as Jekyll's `new_table_search_endpoint` in `_config.yml` and deploy the site. Without this setting the new tab is absent and the existing experience stays intact.
5. Smoke-test the live search button, Enter submission, result map links, and additional result pages. A search can show up to 25 pages; narrow the region or business name for broader matches.

Official references: https://www.data.go.kr/data/15154916/openapi.do and https://developers.cloudflare.com/workers/configuration/secrets/
