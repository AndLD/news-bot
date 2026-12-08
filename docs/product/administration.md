[← Product specification](./README.md)

# Administration

The basic administration of news-bot is a separate **admin bot** in Telegram. It answers only its **administrators**: the members of one
private Telegram chat that is configured for it, the **admin chat**. Adding a person to the admin chat makes them an administrator, and removing
them ends it; the admin bot ignores everyone else. It answers in Ukrainian.

## What an administrator can do

- **Ask for statistics:**
  - the counts of news items found, listed and skipped, and of posts published, rejected and deleted, for today, the last 7 days and the
    last 30 days;
  - the last search runs: when each ran, its run id, its time window, how many items it found and listed, its post, and its errors;
  - the **breakdown** of a run, the last one or the one of a run id: for each topic of the search, its counts in the order a run drops the news
    (found, repeated links, out of scope, excluded with how many each excluding group dropped, without a judgement when there are any, kept by the
    selection, repeated events, taken) and
    how many each source found, from the [records of the run](./news-search.md#the-search-run), with the sources that failed in the run;
    `/breakdown help` explains each count in Ukrainian, naming the excluding groups of the search criteria, and an answer too long for one
    message comes in several;
  - for each channel, the posts published to it and deleted from it;
  - the recent posts, each with its post id, time, number of news items and state, so that an administrator can find the id of a post to
    take down, or of a post that reached no channel (shown as not delivered) to send again.
- **Take a post down:** given a **post id**, the admin bot deletes the post from every network it was published to. The post stays in
  news-bot's store, marked as deleted, as after the [retention period](./publishing.md#deletion-after-the-retention-period).
- **Send again a post that reached no channel:** given the **post id** of a post that no channel accepted (it stays composed, and the
  answer of `/run` names `/resend <post id>`), the admin bot builds it again from its stored listed and skipped items as a run builds it
  ([publishing: no channel](./publishing.md#a-post-that-reached-no-channel)) and publishes it to every channel. It answers whether the post
  was published (with its number of news items), rejected by the language check (with the reason) or again not delivered. A post that is
  published, rejected or deleted is refused, and so is a resend while a run or another resend is working.
- **Pause and resume the schedule:** the scheduled search runs stop until an administrator resumes them; a restart of news-bot keeps the
  pause. A run that is already working finishes, and the deletion after the retention period goes on.
- **Change the times of the schedule:** the admin bot shows the times of the search runs in force (Kyiv time), whether an administrator
  set them or they are the configured default, and whether the schedule is paused. An administrator sets new times of day, which take effect at
  once, without a restart, and are kept over a restart; a run that is already working finishes. Dropping them brings the configured times
  back.
- **Start a search run now:** the run and its post, as a scheduled run makes them, whether the schedule is paused or not; the admin bot says
  when it starts and what it published, and names the sources that failed in it. While another run is working, nothing starts.
- **Learn that a scheduled run went wrong:** without being asked, the admin chat is told when a scheduled run fails (its time, the reason
  and how many scheduled runs in a row have failed), when its post is rejected by the language check (the post id and the reason), when no
  channel takes its post (the post id and `/resend <post id>`), and when a run breaks off before it ends, as when the store is down. Of runs
  that fail one after another, the first, the third and then every sixth are told (the 6th, the 12th, …), and the first scheduled run that
  succeeds after them is told too, with how many failed. The count is the stored runs', so a restart does not forget it; a manual run that
  succeeds ends the row, and one that fails does not count. A manual run is only answered, as below. A message that fails on the network,
  on an error of Telegram's server or on a limit of requests is tried again, up to four times with a growing wait (or the time the limit
  names), holding the run about a minute at most; one that still cannot be sent, or that Telegram refuses, is logged and never fails the run.
  The message of the outlets added is sent the same way.
- **Switch the sources of the search:** the admin bot lists the [sources](./news-search.md#the-search-run), whether each is enabled, and
  whether that comes from the sources file or from an administrator. An administrator switches a source off or on by its id; the switch is
  kept over a restart and applies from the next run, and a run that is already working finishes as it started. Resetting a source brings the
  file's value back.
- **The feeds:** `/feeds` lists every feed the source `rss` reads, from the sources file, found, or added by hand, each with when it last
  answered and with how many items or why it failed, and the outlets with no feed with the reason (none found, the site refuses, removed, not
  searched yet). `/feeds find` searches the outlets that need one and answers again when it ends. `/feeds add <address>` stores an address
  that answers with a feed for its outlet (making one when there is none, which takes no place of those the runs add), and `/feeds remove
  <domain>` takes a feed out so that no search brings it back; the sources file's feeds are changed only in the file, and a blocked domain or
  one of `outlets.neverAdd` is refused.
- **The outlets the runs find:** the admin chat is told of the [outlets](./news-search.md#the-search-run) a run added ("added 3 outlets:
  …; `/outlet off <domain>` to remove one"). `/outlets` lists them, the most kept first, with their state, their topics, in how many runs
  each was kept and whether it has a feed, none was found or the site refuses the request; `/outlet off <domain>` and `/outlet on <domain>` switch one from the next run. An outlet switched
  off is never added again by the runs.
