[← Product specification](./README.md)

# Administration

The basic administration of news-bot is a separate **admin bot** in Telegram. It answers only its **administrators**: the members of one
private Telegram chat that is configured for it, the **admin chat**. Adding a person to the admin chat makes them an administrator, and removing
them ends it; the admin bot ignores everyone else. It answers in Ukrainian.

## What an administrator can do

- **Ask for statistics:**
  - the counts of news items found, listed and skipped, and of posts published, rejected and deleted, for today, the last 7 days and the
    last 30 days;
  - the last search runs: when each ran, its time window, how many items it found and listed, its post, and its errors;
  - for each channel, the posts published to it and deleted from it;
  - the recent posts, each with its post id, time, number of news items and state, so that an administrator can find the id of a post to
    take down.
- **Take a post down:** given a **post id**, the admin bot deletes the post from every network it was published to. The post stays in
  news-bot's store, marked as deleted, as after the [retention period](./publishing.md#deletion-after-the-retention-period).
