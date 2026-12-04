[← Product specification](./README.md)

# Publishing

How the news items of a search run become one post on the social networks, and how the post leaves them.

## The post

- A post is not one news item: it is a **digest**. Each [search run](./news-search.md#the-search-run) that takes news items makes **one post**,
  which lists them grouped by **topic**, and that post is published once to every [channel](#channels-and-networks). A run that takes no news
  item makes no post.
- Every post is kept in news-bot's own store with its own **post id**, with the news items it lists, whatever happens to it on the networks.

## Topics

- The **topics** come from a list the owner edits, without a change of the product. They are the same groups as the
  [topics to include](./news-search.md#topics-to-include) of the search criteria. The first version's topics, in order, with the icons and
  the names a post shows:
  1. 💰 Економіка, фінанси та світ
  2. 🛡 ЗСУ, озброєння та допомога (the national army, its weapons and the international aid)
  3. 🪖 Мобілізація та військовий облік
  4. ⚖️ Держпослуги та закони
  5. 🚆 Інфраструктура та транспорт (nationwide)
  6. ⚡ Енергетика та побут
  7. 🎭 Культура, спорт, IT
  8. 📍 Локальні, with the note «великі міста, лише масштабні зміни» (Kyiv, Kharkiv, Dnipro, Lviv, Odesa, Kryvyi Rih and the other large
     cities, large changes only), in two parts: Міста та влада; Системні зміни
- Each news item belongs to exactly one topic. In the post, the topics follow the order of the list, and a topic with no news item in this
  run is left out.
- One post lists at most the **news limit**, configurable and 30 by default. When a run takes more news items than that, the most important
  ones are listed, and the others are not and stay in news-bot's store as skipped.

## Writing the post

- A post is written **strictly in Ukrainian**, and its language and spelling are checked before it is published. A post that fails the check is
  corrected once and checked again; if it fails again, it is not published, and it stays in news-bot's store as rejected, with the reason.
- The post is written by the **template**: a description the owner edits (for example a JSON file) that sets the post's header, how a topic
  and each news item in it are shown, the text formatting (bold, italics, underline, a spoiler, links), the footer, and the media of the post
  (a photo or a video). The template, like the language rules, is configurable without a change of the product.
- The first version's post follows the owner's draft ([the archive](./archived/README.md#the-draft-of-a-post)), with an empty line between two
  news items:
  - a **header** in bold with the date in capitals (`🇺🇦 ГОЛОВНЕ ЗА 3 ГРУДНЯ`), and under it in italics the weekday and a line of the
    template (`Четвер · дайджест новин, що стосуються кожного`);
  - each **topic**: its icon and name in bold, with its note in italics when it has one, then its news items in one **collapsed quote**
    that a reader expands; a topic in parts shows each part's name underlined before its items;
  - after the header, a **short summary** in a quote, behind the template's label (`⚠️ Коротко:`): one or two sentences on the most
    important news of the post;
  - each **news item**: its emoji, its title, and its source as the link to the news (`💵 Курс НБУ · Мінфін`);
  - in the titles and the summary, **numbers and amounts** shown as code and **deadlines and dates** underlined, a few at most per line;
  - a **footer**: a line hidden as a spoiler and a line of hashtags.
- The **language model writes** what no template can, in one request per post, from the titles of the news items the post lists and
  nothing else, so that the summary never brings back news the search criteria leave out: each item's emoji, the summary, and which
  numbers and dates of a title or of the summary to highlight. It marks them by naming them, and never writes the formatting itself. What
  it does not give, or gives wrong, is left out: an item without a valid emoji shows the template's, a post without a summary has none,
  and a highlight its text does not hold is not shown; when the model gives no answer at all, the post is published without them. The
  summary goes through the language check like the titles: corrected, or the post rejected.

## Channels and networks

- A **channel** is a group or a channel on a social network that news-bot publishes to. The channels are configurable; a post is published to
  every configured channel.
- On Telegram a channel can also be one topic of a forum group: every message of the post goes into that topic. Two topics of one group are two
  channels.
- The first version publishes to **Telegram** only. Instagram, Facebook, Threads and X follow in later versions, each on its own (see the
  [versions](./README.md#versions-of-the-product)).
- A post with media is published as two messages in a row: the media (a photo or a video) first, then the text of the digest. A post without
  media is the text message alone.
- A text too long for one message on a network, which a usual digest is not, is published there as several messages in a row, split between
  news items, never inside one; a topic's collapsed quote is then closed at the end of a message and opened again in the next.
- Each post keeps, for each channel, the ids the network gave its messages there, so that the post can be found and deleted, every message of
  it, on every network later.

## Deletion after the retention period

- Deletion after the **retention period** is optional and off by default (`RETENTION_ENABLED`). The retention period is configurable; by default it is **3 days**, so
  every published post older than 3 days is deleted from every network.
- Deleting a post from the networks never deletes it from news-bot's store; the post is marked as deleted there, with the time.
- An administrator can also take a single post down by hand, through the [admin bot](./administration.md).
