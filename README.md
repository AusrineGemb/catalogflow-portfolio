# CatalogFlow

CatalogFlow is a Shopify app that helps store owners export their products to a Meta (Facebook and Instagram) product catalog.

The project was built as a simplified alternative to apps like Feediyo and Mulwi Shopping Feeds. The goal was to build a working Shopify app and learn how to work with Shopify APIs, product feeds, databases, background jobs, webhooks, and subscription billing.

## Features

- Shopify product data using the Shopify GraphQL Admin API
- Meta product feed generation in CSV format
- Public feed URL for downloading the CSV
- Manual product feed synchronization
- Automatic synchronization for Pro users
- Background synchronization using a job queue
- Grouping of product changes to reduce unnecessary synchronization jobs
- Product filtering by Shopify collections
- Option to exclude out-of-stock products
- Feed preview with search, sorting, and filters
- CSV preview download
- Product validation warnings and errors
- Synchronization history
- Dashboard with product and feed statistics
- Free and Pro subscription plans
- Automatic feed updates when the subscription plan changes
- Store data cleanup when the app is uninstalled

## Tech Stack

- React
- React Router
- Shopify App Bridge
- Shopify Polaris Web Components
- Shopify GraphQL Admin API
- Shopify Webhooks
- Node.js
- JavaScript
- Prisma
- PostgreSQL
- pg-boss
- Docker
- Railway
- GitHub

## How It Works

1. The user installs CatalogFlow on a Shopify store.
2. The user creates a Meta product feed and selects the feed settings.
3. The app fetches product data from Shopify and generates a CSV file containing product titles, prices, availability, image URLs, and other product information.
4. The user can copy the feed URL and use it in Meta Commerce Manager.
5. The feed can be updated manually or automatically, depending on the subscription plan.

## Synchronization

Feed synchronization runs in a separate background worker using pg-boss. This allows synchronization to continue in the background without blocking the user interface.

Shopify product webhooks are used to detect product changes. When multiple products are updated, synchronization jobs are grouped to avoid running a separate synchronization for every product change.

Product data is fetched using GraphQL pagination. If Shopify temporarily limits API requests, the app waits and retries the request.

For Free users, product fetching stops when 100 products matching the feed settings have been collected. Pro users can export all eligible products, subject to Shopify API limits.

Synchronization results, validation issues, and synchronization history are stored in the database.

## Subscription Billing

CatalogFlow uses Shopify's subscription billing system.

| Feature | Free | Pro |
| --- | --- | --- |
| Price | Free | $9.99 USD every 30 days |
| Product limit | 100 | No app-defined limit |
| Manual synchronization | Yes | Yes |
| Automatic synchronization | No | Yes |
| Product filtering | Yes | Yes |
| Feed validation | Yes | Yes |
| Feed preview | Yes | Yes |

Subscription status is stored in PostgreSQL and updated using Shopify subscription webhooks.

When a user upgrades to Pro, the feed is automatically updated to include all eligible products.

When a user downgrades to Free, the feed is automatically reduced to a maximum of 100 products.

Billing has been tested using Shopify test charges. Real payments have not been tested.

## Deployment

The app is deployed on Railway using two separate services:

- Web application
- Background synchronization worker

Both services use the same PostgreSQL database.

The project originally used SQLite during development but was later migrated to PostgreSQL to support background jobs and deployment.

Changes pushed to the main GitHub branch are automatically deployed to Railway.

## Testing

The following functionality has been tested:

- Manual feed synchronization
- Automatic feed synchronization for Pro users
- Free plan 100-product limit
- Pro plan synchronization with 1,066 active products
- Upgrading from Free to Pro
- Downgrading from Pro to Free
- Automatic feed updates after subscription changes
- Automatic synchronization restrictions for Free users
- Shopify API pagination and retry handling
- Product filtering and validation
- Subscription status updates using webhooks
- Grouping synchronization jobs during multiple product updates
- App uninstallation and store data cleanup

During testing, the Pro plan successfully exported 1,066 active products with no validation errors. After downgrading to Free, the feed was automatically reduced to 100 products.

## Current Limitations

- The app currently supports one Meta product feed per store.
- Product catalogs larger than the tested catalog have not been tested.
- Shopify API limits still apply.
- The Meta feed has not yet been tested with a live Meta Commerce Manager catalog.
- Subscription billing has only been tested in Shopify test mode.
- The app has not been published to the Shopify App Store.

## Project Status

The planned features have been implemented and tested.

The app is deployed on Railway and uses PostgreSQL for data storage and pg-boss for background synchronization jobs.

Both Free and Pro plans work in Shopify test mode. Product synchronization has been successfully tested with 1,066 active products.

The project is complete as a learning project.

## References

The project was inspired by:

- [Feediyo](https://feediyo.com/)
- [Mulwi Shopping Feeds](https://apps.shopify.com/mulwi-shopping-feeds)