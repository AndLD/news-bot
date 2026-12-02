[← Product specification](./README.md)

# Publishing

How the news items of a search run become one post on the social networks, and how the post leaves them.

## The post

- A post is not one news item: it is a **digest**. Each [search run](./news-search.md#the-search-run) that takes news items makes **one post**,
  which lists them grouped by **topic**, and that post is published once to every [channel](#channels-and-networks). A run that takes no news
  item makes no post.
- Every post is kept in news-bot's own store with its own **post id**, with the news items it lists, whatever happens to it on the networks.

## Topics

- The **topics** come from a list the owner edits, without a change of the product. The first version's topics are the ones in the
  [news topics](../project-requirements/news-topics.txt) list, the same groups as the [topics to include](./news-search.md#topics-to-include) of
  the search criteria: economy, finance and the world; armed forces, weapons and international aid; mobilisation and military registration;
  public services and laws; infrastructure and transport; energy and daily life; culture, sport and IT; and the local news of Kyiv, Kharkiv
  and Kryvyi Rih, split into cities and their councils, and systemic changes.
- Each news item belongs to exactly one topic. In the post, the topics follow the order of the list, and a topic with no news item in this
  run is left out.
- One post lists at most the **news limit**, configurable and 30 by default. When a run takes more news items than that, the most important
  ones are listed, and the others are not and stay in news-bot's store as skipped.

## Writing the post

- A post is written **strictly in Ukrainian**, and its language and spelling are checked before it is published. A post that fails the check is
  corrected once and checked again; if it fails again, it is not published, and it stays in news-bot's store as rejected, with the reason.
- The post is written by the **template**: a description the owner edits (for example a JSON file) that sets the post's header, how a topic
  and each news item in it are shown, the text formatting (bold, italics, links), and the media of the post (a photo or a video). The
  template, like the language rules, is configurable without a change of the product.

## Channels and networks

- A **channel** is a group or a channel on a social network that news-bot publishes to. The channels are configurable; a post is published to
  every configured channel.
- The first version publishes to **Telegram** only. Instagram, Facebook, Threads and X follow in later versions, each on its own (see the
  [versions](./README.md#versions-of-the-product)).
- A post with media is published as two messages in a row: the media (a photo or a video) first, then the text of the digest. A post without
  media is the text message alone.
- A text too long for one message on a network, which a usual digest is not, is published there as several messages in a row, split between
  news items, never inside one.
- Each post keeps, for each channel, the ids the network gave its messages there, so that the post can be found and deleted, every message of
  it, on every network later.

## Deletion after the retention period

- Deletion after the **retention period** is optional and on by default. The retention period is configurable; by default it is **3 days**, so
  every published post older than 3 days is deleted from every network.
- Deleting a post from the networks never deletes it from news-bot's store; the post is marked as deleted there, with the time.
- An administrator can also take a single post down by hand, through the [admin bot](./administration.md).
