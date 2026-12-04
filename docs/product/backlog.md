[← Product specification](./README.md)

# Backlog

Ideas and wishes that no plan holds yet, one section each: what is wanted, and for whom. An item that is planned leaves this file, and one that is
decided against is deleted.

## Publishing to Instagram, Facebook, Threads and X

The owner wants the posts on these networks too, one network per version, after the first version that publishes to Telegram only.

## Video for YouTube and TikTok

The owner wants a video generated from the news and published to YouTube and TikTok. It is a later wish than the other networks.

## An AI agent that writes the API configuration of a fixed item

A user who adds a fixed item to a template (an item of a topic filled by its own data, such as the NBU's exchange rates, task 8.6) should not wait
for someone to write its API configuration by hand. The owner wants an agent that writes it: from the item's text and description it finds a
suitable public API, writes the configuration that 8.6's generic runner executes, runs it once on the spot, and keeps it only when the values pass
their checks; when no API fits, it gives the item a search query instead, once a search kind of filling exists.

**Depends on, not part of it:** news-bot as a service for many users, which the owner plans and which other work, not yet planned, provides
before this item is promoted: the users' accounts, the storage of each user's templates and configurations, and the guards that requests
described by users need (public HTTPS addresses only, the users' keys stored encrypted). This item uses that storage and those guards; it does not
build them. Not planned in any release (the owner's decision of 2026-12-04).
