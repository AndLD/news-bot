[← Product specification](./README.md)

# Backlog

Ideas and wishes that no plan holds yet, one section each: what is wanted, and for whom. An item that is planned leaves this file, and one that is
decided against is deleted.

## Publishing to Instagram, Facebook, Threads and X

The owner wants the posts on these networks too, one network per version, after the first version that publishes to Telegram only.

## Video for YouTube and TikTok

The owner wants a video generated from the news and published to YouTube and TikTok. It is a later wish than the other networks.

## An AI agent that writes the API configuration of a fixed item

The owner plans to make news-bot a service for many users, each with their own channels, templates and search criteria. A user who adds a fixed
item to a template (an item of a topic filled by its own data, such as the NBU's exchange rates, task 8.6) cannot wait for someone to write its
API configuration by hand. The owner wants an agent that writes it: from the item's text and description it finds a suitable public API, writes
the configuration that 8.6's generic runner executes, runs it once on the spot, and keeps it only when the values pass their checks; when no API
fits, it gives the item a search query instead, whose answer the model reads into the item's fields (a kind of filling 8.6 does not have). The
configurations would then live in the database, per user.

Once users describe the requests, the server makes requests that others choose, so this needs, with it: requests to public HTTPS addresses only,
never to private or internal ones (the cloud's metadata address included), checked after the name is resolved; the users' API keys stored
encrypted and named, never in a configuration; a rate per user and per configuration; and the terms of each API noted. Not planned in any release
(the owner's decision of 2026-12-04).
