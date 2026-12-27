# GNDiscordBot

Simple Discord bot that integrates various utilities, moderation helpers, and a few fun commands.

## Slash Commands

### General
- `/ping` – Simple connectivity test. Replies with **Pong!**.
- `/echo <message>` – Echoes the provided message.
- `/test` – Internal test command.

### Voice / Moderation
- `/aid <user>` – Adds a user to the **ignore disconnect** list so they are not auto-disconnected.
- `/disconnectuser <user>` – Disconnects a user from voice for 1 minute and tracks them in the disconnect list.
- `/removedisconnectuser <user>` – Removes a user from the disconnect list.
- `/disconnectall` – Disconnects all users in all voice channels on the server.
- `/disconnectchannel <channel>` – Disconnects all users in a specific voice channel.
- `/randomdc` – Disconnects one random person in your voice channel, possibly you. Posts a spinning roulette wheel of everyone who could be picked, then disconnects whoever it lands on.
- `/randomdcall` – Disconnects one random person from any voice channel on the server, with the same wheel.
- `/randomdcchannel <channel>` – Disconnects one random person in a specific voice channel, with the same wheel.
- `/spammove <user> <amount>` – Randomly moves a single user between voice channels multiple times.
- `/spammoveall <amount>` – Randomly moves all connected users between voice channels multiple times.
- `/spammovechannel <channel> <amount>` – Randomly moves all users in a specific voice channel multiple times.
- `/spammoveslow <user> <amount>` – Like `/spammove`, but spaces the moves out evenly using the rate limit Discord sends back (about one per second, max 10 moves).

### Music
- `/play <song>` – Plays a song from YouTube in your voice channel. Takes a link or words to search for. If something is already playing, the song is added to the queue. Shows a loading bar until the song starts.
- `/skip` – Skips the current song.
- `/volume <percent>` – Changes the volume for everyone, from 0 to 100. It starts at 30 and goes back to that when the bot restarts.
- `/stop` – Stops the music, clears the queue and leaves the voice channel.

While a song plays, the bot shows a "Now playing" message with the next songs and buttons to pause or resume, skip, stop and change the volume. The buttons and commands only work for people in the bot's voice channel.

The bot leaves by itself when the queue is finished or everyone has left the channel.

Music needs Node 22.12 or newer, and the bot needs the Connect and Speak permissions. The bot downloads the latest [yt-dlp](https://github.com/yt-dlp/yt-dlp) into `bin/` when it starts and checks for a newer version once a day. ffmpeg comes with `npm install`.

#### YouTube cookies
YouTube often blocks servers and asks them to "confirm you're not a bot". The way around it is to give the bot the cookies of a signed-in YouTube account. Use a spare Google account, because YouTube can ban accounts used this way.

1. Open a private browser window and sign in to YouTube with the spare account.
2. In the same tab, open `https://www.youtube.com/robots.txt`.
3. Export the `youtube.com` cookies in Netscape format, for example with the "Get cookies.txt LOCALLY" extension (allow it in private windows first).
4. Close the private window and don't sign out. Otherwise the cookies stop working.
5. Save the file as `youtube-cookies.txt` in the bot's folder. No restart is needed.

Treat the file like a password. Git ignores it. When the block comes back, the cookies have expired, so export them again.

### Bot Settings & Permissions
- `/setcommandsetting <command> <enabled>` – Enables or disables specific bot commands (uses the `BotSettings` table).
- `/setbotpermission <permissionname> <user> <permissionbool>` – Grants or revokes bot permissions for a user.
- `/setdefaultchannel <channelname>` – Sets the default text channel used by the bot for the current server.

### Word Replies / TTS
- `/addbotreply <word> <reply>` – Adds a word + reply pair to the database. When the word appears, the bot can reply via TTS.
- `/editbotreply <word> <reply>` – Edits the reply associated with an existing word.
- `/deletebotreply <word>` – Removes a word + reply pair from the database.

### WoW / Blacklist
- `/addblacklist <raiderio>` – Adds a World of Warcraft character to the M+ blacklist using a Raider.IO URL.
- `/getblacklist` – Shows a formatted list of all characters in the M+ blacklist.
- `/wowtoken` – Displays the current WoW Token price in gold.

### Put.io Integration
- `/addtoputio <magnetlink>` – Adds a torrent magnet link to your Put.io account.

### AI
- `/roast <user> [about]` – Writes an AI roast of a user, optionally about something specific. Needs `OPENAI_API_KEY`.

### Games
- `/rollphasmo` – Starts a Phasmophobia roulette that rolls random items using interactive buttons.

## Notes
- Most commands are implemented as Discord slash commands using `@discordjs/builders`.
- Some commands require specific bot permissions (managed via `/setbotpermission`).

## Deployment
Every push to `main` runs `.github/workflows/deploy.yml`, which connects to the server over SSH, pulls `main`, installs packages and restarts the bot with pm2. You can also start it by hand from the repo's **Actions** tab. The bot's folder and pm2 id are set at the top of the workflow file.

It needs these repository secrets (**Settings > Secrets and variables > Actions**):
- `SSH_HOST` – Server address.
- `SSH_USER` – User that runs the bot in pm2.
- `SSH_PRIVATE_KEY` – Private half of an SSH key used only for deploys.
- `SSH_HOST_KEY` – Server's public host key, e.g. the contents of `/etc/ssh/ssh_host_ed25519_key.pub`.
- `SSH_PORT` – Only if the server doesn't use port 22.
