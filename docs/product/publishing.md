[← Product specification](./README.md)

# Publishing

How a news item becomes a post on the social networks, and how the post leaves them.

## The post

- Each news item taken by a [search run](./news-search.md#the-search-run) becomes one **post**. Every post is kept in news-bot's own store with
  its own **post id**, whatever happens to it on the networks.
- A post is written **strictly in Ukrainian**, and its language and spelling are checked before it is published. A post that fails the check is
  corrected once and checked again; if it fails again, it is not published, and it stays in news-bot's store as rejected, with the reason.
- One search run publishes at most the **post limit**, configurable and 10 by default. When a run takes more news items than that, the most
  important ones are published, and the others are not published and stay in news-bot's store as skipped.
- The post is written by the **template**: a description the owner edits (for example a JSON file) that sets the text and its formatting
  (bold, italics, links) and the media of the post (a photo or a video). The template, like the language rules, is configurable without a
  change of the product.

## Channels and networks

- A **channel** is a group or a channel on a social network that news-bot publishes to. The channels are configurable; a post is published to
  every configured channel.
- The first version publishes to **Telegram** only. Instagram, Facebook, Threads and X follow in later versions, each on its own (see the
  [versions](./README.md#versions-of-the-product)).
- Each post keeps, for each channel, the id the network gave it there, so that the post can be found and deleted on every network later.

## Deletion after the retention period

- Deletion after the **retention period** is optional and on by default. The retention period is configurable; by default it is **3 days**, so
  every published post older than 3 days is deleted from every network.
- Deleting a post from the networks never deletes it from news-bot's store; the post is marked as deleted there, with the time.
- An administrator can also take a single post down by hand, through the [admin bot](./administration.md).
