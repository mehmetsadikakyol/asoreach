# ASOReach

An App Store Optimization tool: keyword rank tracking, download and revenue estimates, and Apple Search Ads competitor monitoring.

## Architecture

| Part | Tech |
|---|---|
| `apps/web` | React + Vite front end and a Hono API on Cloudflare Workers, with D1 (SQLite) migrations |
| `apps/crawler` | AWS Lambda crawler for App Store search results and Search Ads data |
| `apps/ads-agent` | macOS launchd agent that keeps an Apple Ads session alive through WebDriver |
| `packages/shared` | Types shared between the apps |
| `spike/` | Early experiments and data used to calibrate popularity and estimates |

## Features

- Keyword rank tracking with history charts
- Search Ads share of voice per keyword with tiered scan cadence
- Download/revenue estimates and top charts
- Accounts with email verification and password reset
